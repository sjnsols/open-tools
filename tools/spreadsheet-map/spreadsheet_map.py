"""Map the spreadsheets of a folder: which lists are kept in several files, which files are copies.

Point it at a folder of Excel and CSV files. It compares what the columns hold, not only their names, and
writes one HTML page. It only reads the files, and nothing leaves the computer.
"""

from __future__ import annotations

import argparse
import csv
import html
import io
import os
import re
import sys
import unicodedata
import zipfile
import zlib
from collections import Counter, defaultdict
from collections.abc import Iterable, Iterator
from dataclasses import dataclass, field
from pathlib import Path
from typing import IO
from urllib.parse import unquote
from xml.etree import ElementTree

KINDS = {".xlsx", ".xlsm", ".xls", ".csv", ".tsv"}
MAX_FILE = 100 * 1024 * 1024
MAX_UNPACKED = 200 * 1024 * 1024  # a small workbook can unpack to gigabytes
MAX_ROWS = 200_000
MAX_COLUMNS = 256
HEADER_LINES = 15  # reports start with a few title lines

# Two columns hold the same list when at least this many different values are in both...
MIN_SHARED = 5
# ...and they are at least this share of the shorter column.
SHARED_PART = 0.5
# Two tables are copies when this share of the rows of the shorter one is in the other.
COPIED_PART = 0.8
MIN_ROWS = 5
# A value found in many columns is compared with the first of them only: enough to group them all.
FIRST_HOLDERS = 50

Text = tuple[str, str]  # the same words in English and in French


class Unreadable(Exception):
    """A file that can't be read, with the reason."""

    def __init__(self, english: str, french: str) -> None:
        super().__init__(english)
        self.reason: Text = (english, french)


@dataclass
class Column:
    file: str
    sheet: str
    header: str
    values: frozenset[str]


@dataclass
class Table:
    file: str
    sheet: str
    rows: Counter[str]  # one entry per row, whatever the order of the rows
    columns: list[Column]


@dataclass
class SharedList:
    """One list of values kept in several files."""

    columns: list[Column]

    @property
    def files(self) -> list[str]:
        return sorted({column.file for column in self.columns})

    @property
    def headers(self) -> list[str]:
        """The names the list goes by, most common first."""
        counted = Counter(column.header for column in self.columns)
        return sorted(counted, key=lambda header: (-counted[header], header))

    @property
    def size(self) -> int:
        return len(frozenset[str]().union(*(column.values for column in self.columns)))

    @property
    def places(self) -> list[tuple[str, str, str]]:
        return sorted(
            (column.file, column.sheet, column.header) for column in self.columns
        )


@dataclass
class Copies:
    """Tables that hold the same rows. `common` is the fewest rows found in two of them."""

    places: list[tuple[str, str]]  # file, sheet
    common: int
    rows: int

    @property
    def files(self) -> list[str]:
        return sorted({file for file, _ in self.places})


@dataclass(frozen=True, order=True)
class Link:
    source: str
    target: str
    found: bool


@dataclass
class Map:
    folder: str
    files: int = 0
    lists: list[SharedList] = field(default_factory=list)
    copies: list[Copies] = field(default_factory=list)
    links: list[Link] = field(default_factory=list)
    unread: dict[str, Text] = field(default_factory=dict)


# ---------- reading files ----------


def plain(text: str) -> str:
    """Lower case, without accents, single spaces: "Ana ROY " and "ana roy" are the same value."""
    decomposed = unicodedata.normalize("NFD", text)
    letters = "".join(c for c in decomposed if not unicodedata.combining(c))
    return " ".join(letters.lower().split())


def decode(data: bytes) -> str:
    """Excel saves CSV files in UTF-8, UTF-16 or Windows-1252."""
    if data[:2] in (b"\xff\xfe", b"\xfe\xff"):
        return data.decode("utf-16", errors="replace")
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        return data.decode("cp1252", errors="replace")


def read_text(data: bytes) -> Iterator[list[str]]:
    text = decode(data)
    top = re.sub(r'"[^"]*"', "", "\n".join(text[:100_000].splitlines()[:HEADER_LINES]))
    delimiter = max(",;\t|", key=top.count)
    csv.field_size_limit(MAX_FILE)  # one unclosed quote can swallow the rest of a file
    yield from csv.reader(io.StringIO(text, newline=""), delimiter=delimiter)


class Limited(io.RawIOBase):
    """Reads one file of a workbook, and stops at what no real workbook contains."""

    def __init__(self, source: IO[bytes], book: Workbook) -> None:
        self.source = source
        self.book = book
        self.tail = b""

    def readable(self) -> bool:
        return True

    def read(self, size: int = -1) -> bytes:
        data = self.source.read(size if size > 0 else 65_536)
        self.book.budget -= len(data)
        if self.book.budget < 0:
            raise Unreadable(
                "Too large: over 200 MB once unpacked",
                "Trop volumineux : plus de 200 Mo une fois ouvert",
            )
        # Excel never writes a DOCTYPE; one is only useful to an attack on the parser.
        if b"<!DOCTYPE" in self.tail + data:
            raise ValueError("unexpected DOCTYPE")
        self.tail = data[-8:]
        return data


class Workbook:
    """The cell values of an .xlsx file. Formulas and macros are never run."""

    def __init__(self, data: bytes) -> None:
        self.archive = zipfile.ZipFile(io.BytesIO(data))
        self.budget = MAX_UNPACKED
        self.names = set(self.archive.namelist())

    def elements(self, name: str, tag: str) -> Iterator[ElementTree.Element]:
        """Each element with this tag, forgotten once used, so a long sheet stays small in memory."""
        if name not in self.names:
            return
        with self.archive.open(name) as source:
            for _, element in ElementTree.iterparse(Limited(source, self)):
                if element.tag.rpartition("}")[2] == tag:
                    yield element
                    element.clear()

    def sheets(self) -> Iterator[tuple[str, Iterator[list[str]]]]:
        links = {
            link.get("Id"): link.get("Target", "")
            for link in self.elements("xl/_rels/workbook.xml.rels", "Relationship")
        }
        if "xl/workbook.xml" not in self.names:
            raise ValueError("not a workbook")
        strings = [
            self.text_of(item) for item in self.elements("xl/sharedStrings.xml", "si")
        ]
        dates = self.date_styles()
        sheets = []
        for sheet in self.elements("xl/workbook.xml", "sheet"):
            link = next(
                (value for name, value in sheet.items() if name.endswith("}id")), ""
            )
            sheets.append((sheet.get("name", ""), link))
        for title, link in sheets:
            target = links.get(link, "")
            name = target[1:] if target.startswith("/") else f"xl/{target}"
            yield title, self.rows(name, strings, dates)

    def text_of(self, item: ElementTree.Element) -> str:
        return "".join(part.text or "" for part in item.iterfind(".//{*}t"))

    def date_styles(self) -> set[int]:
        """The style numbers that show a date: Excel stores dates as plain day counts."""
        custom = {
            int(style.get("numFmtId", "0"))
            for style in self.elements("xl/styles.xml", "numFmt")
            if re.search(
                r"[yd]",
                re.sub(r'"[^"]*"|\[[^\]]*\]', "", style.get("formatCode", "")),
                re.IGNORECASE,
            )
        }
        found = set()
        for formats in self.elements("xl/styles.xml", "cellXfs"):
            for index, style in enumerate(formats):
                number = int(style.get("numFmtId", "0"))
                if 14 <= number <= 22 or number in custom:
                    found.add(index)
        return found

    def rows(
        self, name: str, strings: list[str], dates: set[int]
    ) -> Iterator[list[str]]:
        for row in self.elements(name, "row"):
            cells: dict[int, str] = {}
            for position, cell in enumerate(row):
                column = column_index(cell.get("r"), position)
                if column < MAX_COLUMNS:
                    cells[column] = self.value(cell, strings, dates)
            yield [cells.get(i, "") for i in range(max(cells, default=-1) + 1)]

    def value(
        self, cell: ElementTree.Element, strings: list[str], dates: set[int]
    ) -> str:
        if cell.get("t") == "inlineStr":
            return self.text_of(cell)
        value = cell.findtext("{*}v") or ""
        if cell.get("t") == "s":
            return strings[int(value)]
        if value and int(cell.get("s", "0")) in dates:
            return f"date {value}"  # never mistaken for a job number
        return value

    def linked_files(self) -> set[str]:
        """The names of the other workbooks this one reads."""
        targets = set()
        for name in self.names:
            if re.fullmatch(r"xl/externalLinks/_rels/[^/]+\.rels", name):
                for link in self.elements(name, "Relationship"):
                    targets.add(re.split(r"[\\/]", unquote(link.get("Target", "")))[-1])
        return targets - {""}


def column_index(reference: str | None, position: int) -> int:
    """ "C7" is the third column: 2."""
    letters = re.match(r"[A-Z]{1,3}", reference or "")
    if not letters:
        return position
    index = 0
    for letter in letters[0]:
        index = index * 26 + ord(letter) - 64
    return index - 1


# ---------- understanding tables ----------

MONTH = (
    r"(jan(uary|v(ier)?)?|feb(ruary)?|fev(r(ier)?)?|mar(ch|s)?|apr(il)?|avr(il)?|may|mai|june?|juin|july?|juil(let)?"
    r"|aug(ust)?|aout|sept?(embe?re?)?|oct(ob(er|re))?|nov(emb(er|re))?|dec(emb(er|re))?)"
)
DATE = re.compile(
    r"date \d.*"  # an Excel date, see Workbook.value
    r"|\d{1,4}([-/.])\d{1,2}\1\d{1,4}([ t].*)?"  # 2026-12-01, 1/12/2026
    r"|\d{1,2}:\d{2}.*"
    rf"|(\d{{1,2}}[ .-]+)?{MONTH}\.?([ ,.-]+\d{{1,4}}){{1,2}}"  # 1 dec. 2026, december 1, 2026
)
AMOUNT = re.compile(
    r"\b(amount|total|subtotal|price|cost|balance|debit|credit|paid|due|qty|quantity|hours|sales|revenue|budget"
    r"|montant|sous-total|prix|cout|solde|paye|du|qte|quantite|heures|ventes|revenus?|taxes?)\b"
)
YEAR = re.compile(r"(19|20)\d\d")


def is_list_value(value: str) -> bool:
    """Names, codes, phones and long numbers make a list; amounts, dates and quantities don't."""
    if DATE.fullmatch(value):
        return False
    if re.search(r"[^\W\d]", value):
        return True
    if re.search(r"[.,]\d{1,2}$", value) or "%" in value or "$" in value:
        return False
    return len(re.sub(r"\D", "", value)) >= 4


def split_header(rows: list[list[str]]) -> tuple[list[str], list[list[str]]]:
    """The column names and the data. Title lines above are dropped; without names, columns get numbers."""
    width = max(len(row) for row in rows)
    filled = [sum(cell.strip() != "" for cell in row) for row in rows[:HEADER_LINES]]
    for index, count in enumerate(filled):
        names = [cell.strip() for cell in rows[index]]
        numbers = sum(re.match(r"[-$(]?\d|date \d", name) is not None for name in names)
        if count >= 0.6 * max(filled) and numbers < count / 2:
            names += [""] * (width - len(names))
            return [name or f"Column {i + 1}" for i, name in enumerate(names)], rows[
                index + 1 :
            ]
    return [f"Column {i + 1}" for i in range(width)], rows


def make_table(file: str, sheet: str, source: Iterable[list[str]]) -> Table | None:
    rows = []
    for row in source:
        if any(cell.strip() for cell in row):
            rows.append(row[:MAX_COLUMNS])
        if len(rows) > MAX_ROWS:
            break
    if len(rows) < 2:
        return None
    headers, data = split_header(rows)
    counted: Counter[str] = Counter()
    found: list[list[str]] = [[] for _ in headers]
    for row in data:
        cells = [plain(cell) for cell in row]
        counted["\x1f".join(cells).rstrip("\x1f")] += 1
        for i, cell in enumerate(cells):
            if cell:
                found[i].append(cell)
    columns = []
    for header, values in zip(headers, found, strict=True):
        useful = {value for value in values if is_list_value(value)}
        numbers = not any(re.search(r"[^\W\d]", value) for value in useful)
        if numbers and (
            AMOUNT.search(plain(header))
            or all(YEAR.fullmatch(value) for value in useful)
        ):
            continue  # 1000, 2000 and 3000 under "Amount" are not job numbers
        if len(useful) >= MIN_SHARED and sum(
            value in useful for value in values
        ) >= 0.8 * len(values):
            columns.append(Column(file, sheet, header, frozenset(useful)))
    return Table(file, sheet, counted, columns)


def read_file(path: Path, name: str) -> tuple[list[Table], set[str]]:
    """The tables of a file, and the names of the workbooks it reads."""
    if path.stat().st_size > MAX_FILE:
        raise Unreadable("Too large: over 100 MB", "Trop volumineux : plus de 100 Mo")
    data = path.read_bytes()
    if data[:4] == b"\xd0\xcf\x11\xe0":
        raise Unreadable(
            "Older Excel format, or a password: save it as .xlsx without a password",
            "Ancien format Excel ou mot de passe : enregistrez-le en .xlsx sans mot de passe",
        )
    try:
        if data[:4] == b"PK\x03\x04":
            book = Workbook(data)
            tables = [make_table(name, sheet, rows) for sheet, rows in book.sheets()]
            links = book.linked_files()
        else:
            tables = [make_table(name, "", read_text(data))]
            links = set()
    except (
        zipfile.BadZipFile,
        zlib.error,
        EOFError,
        ElementTree.ParseError,
        KeyError,
        ValueError,
        IndexError,
        NotImplementedError,
        RuntimeError,  # an encrypted zip
        csv.Error,
    ) as error:
        raise Unreadable(
            "Damaged, or not a spreadsheet", "Endommagé, ou n'est pas un tableur"
        ) from error
    return [table for table in tables if table], links


def spreadsheets(folder: Path) -> Iterator[Path]:
    """Every spreadsheet under a folder. Links to other places aren't followed."""
    for place, folders, names in os.walk(folder):
        folders[:] = sorted(name for name in folders if not name.startswith("."))
        for name in sorted(names):
            path = Path(place, name)
            # Excel keeps a small "~$name.xlsx" next to a file while it is open.
            if (
                path.suffix.lower() in KINDS
                and not name.startswith(("~$", "."))
                and not path.is_symlink()
            ):
                yield path


# ---------- comparing ----------


class Groups:
    """Things that belong together, directly or through another one (union-find)."""

    def __init__(self) -> None:
        self.parent: dict[int, int] = {}

    def root(self, item: int) -> int:
        self.parent.setdefault(item, item)
        while self.parent[item] != item:
            self.parent[item] = self.parent[self.parent[item]]
            item = self.parent[item]
        return item

    def join(self, a: int, b: int) -> None:
        self.parent[self.root(a)] = self.root(b)

    def all(self) -> Iterator[list[int]]:
        members = defaultdict(list)
        for item in list(self.parent):
            members[self.root(item)].append(item)
        yield from members.values()


def count_common(sets: list[Iterable[str]]) -> Counter[tuple[int, int]]:
    """How many values each two sets share. Only pairs that share something are looked at."""
    holders = defaultdict(list)
    for index, values in enumerate(sets):
        for value in values:
            holders[value].append(index)
    common: Counter[tuple[int, int]] = Counter()
    for indexes in holders.values():
        for place, first in enumerate(indexes[:FIRST_HOLDERS]):
            common.update((first, other) for other in indexes[place + 1 :])
    return common


def find_copies(tables: list[Table]) -> list[Copies]:
    groups = Groups()
    shared: dict[int, list[int]] = defaultdict(list)
    for (a, b), common in count_common([table.rows for table in tables]).items():
        first, second = tables[a], tables[b]
        shorter = min(len(first.rows), len(second.rows))
        same = shorter > 1 and first.rows == second.rows
        if first.file != second.file and (
            same or (shorter >= MIN_ROWS and common >= COPIED_PART * shorter)
        ):
            groups.join(a, b)
            shared[a].append(common)
            shared[b].append(common)
    copies = []
    for group in groups.all():
        places = sorted((tables[i].file, tables[i].sheet) for i in group)
        common = min(count for i in group for count in shared[i])
        copies.append(Copies(places, common, max(len(tables[i].rows) for i in group)))
    return sorted(copies, key=lambda copy: (-len(copy.places), -copy.rows, copy.places))


def find_lists(tables: list[Table], copies: list[Copies]) -> list[SharedList]:
    """Columns that hold the same values in different files. Copies of a table count once."""
    origin = {place: copy.places[0] for copy in copies for place in copy.places}
    columns = [column for table in tables for column in table.columns]
    groups = Groups()
    for (a, b), common in count_common([column.values for column in columns]).items():
        shorter = min(len(columns[a].values), len(columns[b].values))
        if common >= MIN_SHARED and common >= SHARED_PART * shorter:
            groups.join(a, b)
    lists = []
    for group in groups.all():
        members = [columns[i] for i in sorted(group)]
        tables_apart = {
            origin.get((column.file, column.sheet), (column.file, column.sheet))
            for column in members
        }
        if len(tables_apart) > 1 and len({column.file for column in members}) > 1:
            lists.append(SharedList(members))
    return sorted(
        lists, key=lambda shared: (-len(shared.files), -shared.size, shared.places)
    )


def build_map(folder: Path) -> Map:
    result = Map(folder.resolve().name)
    tables: list[Table] = []
    links: list[tuple[str, str]] = []
    names = set()
    for path in spreadsheets(folder):
        name = path.relative_to(folder).as_posix()
        result.files += 1
        names.add(path.name.lower())
        try:
            found, targets = read_file(path, name)
        except Unreadable as problem:
            result.unread[name] = problem.reason
            continue
        except OSError as error:
            result.unread[name] = (
                f"Could not be opened: {error.strerror}",
                f"N'a pas pu être ouvert : {error.strerror}",
            )
            continue
        tables += found
        links += [(name, target) for target in targets]
    result.copies = find_copies(tables)
    result.lists = find_lists(tables, result.copies)
    result.links = sorted(
        Link(source, target, target.lower() in names) for source, target in links
    )
    return result


# ---------- the report ----------

STYLE = """
:root{--bg:#f2f4f1;--surface:#e6eae5;--ink:#1f2a26;--muted:#5a6762;--wire:#0e7c74;--hub:#e3a21a;--hub-ink:#1f2a26;
--line:#c9d1cc;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--bg:#141b19;--surface:#1c2522;--ink:#e4ebe7;--muted:#9aa8a2;--wire:#3cc2b5;
--hub:#f0b84a;--hub-ink:#141b19;--line:#2e3a36}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:1.0625rem/1.55 'Schibsted Grotesk',system-ui,sans-serif;
overflow-wrap:anywhere}
.in{max-width:62rem;margin:0 auto;padding:0 1.25rem}
header{background:var(--surface);padding:2.5rem 0}
.big{flex:none;min-width:6rem;padding:.6rem 1rem;border-radius:.75rem;background:var(--hub);color:var(--hub-ink);
font-size:4rem;font-weight:800;line-height:1.1;text-align:center}
h1{display:flex;gap:1.25rem;align-items:center;margin:0 0 1rem;font-size:clamp(1.6rem,4.5vw,2.5rem);line-height:1.15;letter-spacing:-.02em;text-wrap:balance;
overflow-wrap:normal}
h2{margin:3.5rem 0 .5rem;font-size:1.5rem;line-height:1.25}
h3{margin:2rem 0 .25rem;font-size:1.1875rem}
p{margin:.5rem 0;max-width:42rem}
.quiet{color:var(--muted)}
.map{display:grid;grid-template-columns:minmax(0,5fr) minmax(2.5rem,3fr) minmax(0,5fr);margin:1.5rem 0}
.map ul{display:grid;grid-auto-rows:1fr;margin:0;padding:0;list-style:none}
.map li{display:flex;align-items:center;min-height:3.75rem}
.map span{width:100%;padding:.4rem .7rem;border-radius:.5rem;font-size:.9375rem;line-height:1.3}
.files span{border:2px dashed var(--muted)}
.lists span{border:2px solid var(--wire);font-weight:700}
.map svg{width:100%;height:100%}
.map path{fill:none;stroke:var(--wire);stroke-width:2;stroke-dasharray:5 5;vector-effect:non-scaling-stroke}
table{width:100%;margin:.75rem 0;border-collapse:collapse}
th,td{padding:.5rem 1rem .5rem 0;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
th{color:var(--muted);font-size:.9375rem;font-weight:500}
td.n{width:30%;font-variant-numeric:tabular-nums}
.bar{display:block;height:.4rem;margin-top:.3rem;border-radius:.2rem;background:var(--line)}
.bar i{display:block;height:100%;border-radius:.2rem;background:var(--wire)}
li{margin:.4rem 0}
.map li{margin:0}
a{color:var(--wire)}
footer{margin-top:4rem;padding:2rem 0 3rem;background:var(--surface)}
@media (max-width:40rem){
header{padding:1.75rem 0}h1{gap:1rem}.big{min-width:4rem;font-size:2.75rem;padding:.5rem .75rem}
.map span{padding:.35rem .5rem;font-size:.8125rem}.map li{min-height:4.5rem}
thead{position:absolute;clip-path:inset(50%)}
tr{display:block;padding:.6rem 0;border-bottom:1px solid var(--line)}
td,td.n{display:block;width:auto;padding:.1rem 0;border:0}
td:first-child{font-weight:700}
}
@media print{header,footer{background:none}h2,h3{break-after:avoid}tr{break-inside:avoid}}
"""

MAPPED_FILES = 14  # more boxes than this and the drawing stops being readable
MAPPED_LISTS = 8
DETAILED = 40


class Report:
    """The page a manager opens: the answer, the drawing, then the details. It holds no value from the files."""

    def __init__(self, result: Map, french: bool) -> None:
        self.map = result
        self.french = french

    def say(self, english: str, french: str) -> str:
        return french if self.french else english

    def count(self, number: int, one: Text, many: Text) -> str:
        words = one if number == 1 or (self.french and number == 0) else many
        return f"{self.number(number)} {self.say(*words)}"

    def number(self, number: int) -> str:
        return f"{number:,}".replace(",", "\u00a0" if self.french else ",")

    def headline(self) -> str:
        number = len(self.map.lists)
        if not number:
            return self.say(
                "No list is kept in two places",
                "Aucune liste ne se trouve à deux endroits",
            )
        return self.count(
            number,
            (
                "list is kept in more than one file",
                "liste se trouve dans plus d'un fichier",
            ),
            (
                "lists are kept in more than one file",
                "listes se trouvent dans plus d'un fichier",
            ),
        )

    def files(self) -> str:
        return self.count(
            self.map.files, ("spreadsheet", "tableur"), ("spreadsheets", "tableurs")
        )

    def groups(self) -> str:
        return self.count(
            len(self.map.copies),
            ("group of copies", "groupe de copies"),
            ("groups of copies", "groupes de copies"),
        )

    def links(self) -> str:
        return self.count(
            len(self.map.links),
            ("link between workbooks", "lien entre classeurs"),
            ("links between workbooks", "liens entre classeurs"),
        )

    def unread(self) -> str:
        return self.count(
            len(self.map.unread),
            ("file not read", "fichier non lu"),
            ("files not read", "fichiers non lus"),
        )

    def summary(self) -> str:
        parts = [self.files()]
        if self.map.copies:
            parts.append(self.groups())
        if self.map.links:
            parts.append(self.links())
        if self.map.unread:
            parts.append(self.unread())
        return " · ".join(parts)

    def page(self) -> str:
        title = self.say("Spreadsheet map", "Carte des tableurs")
        folder = self.say("Folder: ", "Dossier : ") + (self.map.folder or "/")
        heading = self.headline()
        if self.map.lists:
            number, words = heading.split(" ", 1)
            heading = f'<span class="big">{number}</span> <span>{words}</span>'
        body = [
            self.shared_lists(),
            self.copied_files(),
            self.linked_books(),
            self.next_steps(),
            self.unread_files(),
        ]
        return (
            f'<!doctype html>\n<html lang="{self.say("en", "fr")}">\n<head>\n<meta charset="utf-8">\n'
            '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
            "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'\">\n"
            f"<title>{self.headline()} · {title}</title>\n<style>{STYLE}</style>\n</head>\n<body>\n"
            f'<header><div class="in"><h1>{heading}</h1>\n'
            f'<p>{self.summary()}</p>\n<p class="quiet">{text(folder)}</p></div></header>\n'
            f'<main class="in">\n{"".join(body)}</main>\n{self.footer()}</body>\n</html>\n'
        )

    def shared_lists(self) -> str:
        if not self.map.lists:
            return self.section(
                self.say("Nothing to merge", "Rien à regrouper"),
                self.say(
                    "No two files hold the same names, codes or numbers.",
                    "Aucun fichier ne contient les mêmes noms, codes ou numéros qu'un autre.",
                ),
            )
        parts = [
            self.section(
                self.say("Where each list is kept", "Où se trouve chaque liste"),
                self.say(
                    "On the left, your files today. On the right, the lists they repeat. "
                    "Each extra line is a place where someone has to make the same change again.",
                    "À gauche, vos fichiers aujourd'hui. À droite, les listes qu'ils répètent. "
                    "Chaque ligne de plus est un endroit où quelqu'un doit refaire le même changement.",
                ),
            ),
            self.drawing(),
        ]
        parts += [self.shared_list(shared) for shared in self.map.lists[:DETAILED]]
        return "".join(parts) + self.more(len(self.map.lists))

    def drawing(self) -> str:
        lists = self.map.lists[:MAPPED_LISTS]
        files = list(dict.fromkeys(file for shared in lists for file in shared.files))
        shown = files[:MAPPED_FILES]
        wires = []
        for column, shared in enumerate(lists):
            for file in shared.files:
                if file in shown:
                    y = (shown.index(file) + 0.5) / len(shown) * 100
                    end = (column + 0.5) / len(lists) * 100
                    wires.append(
                        f'<path d="M0 {y:.1f}C50 {y:.1f} 50 {end:.1f} 100 {end:.1f}"/>'
                    )
        left = "".join(f"<li><span>{text(file)}</span></li>" for file in shown)
        right = "".join(
            f"<li><span>{text(shared.headers[0])}</span></li>" for shared in lists
        )
        hidden = []
        if len(files) > len(shown):
            hidden.append(
                self.count(
                    len(files) - len(shown),
                    ("more file", "autre fichier"),
                    ("more files", "autres fichiers"),
                )
            )
        if len(self.map.lists) > len(lists):
            rest = len(self.map.lists) - len(lists)
            hidden.append(
                self.count(
                    rest, ("more list", "autre liste"), ("more lists", "autres listes")
                )
            )
        note = self.say("Not drawn: ", "Non dessinés : ") + ", ".join(hidden)
        return (
            f'<div class="map"><ul class="files">{left}</ul>'
            '<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">'
            f'{"".join(wires)}</svg><ul class="lists">{right}</ul></div>\n'
            + (f'<p class="quiet">{note}</p>\n' if hidden else "")
        )

    def shared_list(self, shared: SharedList) -> str:
        others = shared.headers[1:]
        also = (
            self.say("Also called: ", "Aussi appelée : ") + ", ".join(others) + ". "
            if others
            else ""
        )
        values = self.count(
            shared.size,
            ("different value in all.", "valeur différente en tout."),
            ("different values in all.", "valeurs différentes en tout."),
        )
        everywhere = len(
            frozenset.intersection(*(column.values for column in shared.columns))
        )
        in_all = self.say(
            f"{self.number(everywhere)} of them are in every file.",
            f"{self.number(everywhere)} se trouvent dans tous les fichiers.",
        )
        rows = [
            [
                text(column.file),
                text(" · ".join(filter(None, [column.sheet, column.header]))),
                self.part(len(column.values), shared.size),
            ]
            for column in sorted(
                shared.columns,
                key=lambda c: (-len(c.values), c.file, c.sheet, c.header),
            )
        ]
        heads = [
            self.say("File", "Fichier"),
            self.say("Column", "Colonne"),
            self.say("Values it has", "Valeurs présentes"),
        ]
        return f"<h3>{text(shared.headers[0])}</h3>\n<p>{text(also)}{values} {in_all}</p>\n{table(heads, rows)}"

    def part(self, some: int, whole: int) -> str:
        words = self.say(
            f"{self.number(some)} of {self.number(whole)}",
            f"{self.number(some)} sur {self.number(whole)}",
        )
        return f'{words}<span class="bar"><i style="width:{some / whole * 100:.0f}%"></i></span>'

    def copied_files(self) -> str:
        if not self.map.copies:
            return ""
        parts = [
            self.section(
                self.say("Copies of the same table", "Copies du même tableau"),
                self.say(
                    "These files hold the same rows, or nearly. If someone changes one, the others are wrong.",
                    "Ces fichiers contiennent les mêmes lignes, ou presque. Si l'un change, les autres sont faux.",
                ),
            )
        ]
        for copy in self.map.copies[:DETAILED]:
            some, whole = self.number(copy.common), self.number(copy.rows)
            same = self.say(
                f"{some} of {whole} rows are the same.",
                f"{some} lignes sur {whole} sont identiques.",
            )
            if len(copy.places) > 2:
                same = self.say(
                    f"At least {some} of {whole} rows are the same.",
                    f"Au moins {some} lignes sur {whole} sont identiques.",
                )
            names = "".join(
                f"<li>{text(' · '.join(filter(None, place)))}</li>"
                for place in copy.places
            )
            parts.append(f"<p>{same}</p>\n<ul>{names}</ul>\n")
        return "".join(parts) + self.more(len(self.map.copies))

    def linked_books(self) -> str:
        if not self.map.links:
            return ""
        found = {
            True: self.say("In this folder", "Dans ce dossier"),
            False: self.say("Not in this folder", "Absent de ce dossier"),
        }
        rows = [
            [text(link.source), text(link.target), found[link.found]]
            for link in self.map.links
        ]
        heads = [
            self.say("Workbook", "Classeur"),
            self.say("Reads", "Lit"),
            self.say("Where it is", "Où il est"),
        ]
        return self.section(
            self.say(
                "Workbooks that read another one", "Classeurs qui en lisent un autre"
            ),
            self.say(
                "Move or rename the second file and the formulas of the first one stop working.",
                "Si le deuxième fichier est déplacé ou renommé, les formules du premier ne fonctionnent plus.",
            ),
        ) + table(heads, rows)

    def next_steps(self) -> str:
        if not self.map.lists and not self.map.copies:
            return ""
        steps = [
            self.say(
                "For each list, choose the one file that is right, and one person who changes it.",
                "Pour chaque liste, choisissez le fichier qui fait foi et une seule personne qui le modifie.",
            ),
            self.say(
                "Archive the copies, or give them a name that says they are old.",
                "Archivez les copies, ou donnez-leur un nom qui indique qu'elles sont anciennes.",
            ),
            self.say(
                "Where a file repeats the list, look it up from the right file instead of typing it.",
                "Là où un fichier répète la liste, allez la chercher dans le bon fichier au lieu de la retaper.",
            ),
        ]
        items = "".join(f"<li>{step}</li>" for step in steps)
        return (
            self.section(self.say("Where to start", "Par où commencer"), "")
            + f"<ol>{items}</ol>\n"
        )

    def unread_files(self) -> str:
        if not self.map.unread:
            return ""
        rows = [
            [text(file), text(self.say(*reason))]
            for file, reason in sorted(self.map.unread.items())
        ]
        return self.section(self.unread(), "") + table(
            [self.say("File", "Fichier"), self.say("Reason", "Raison")], rows
        )

    def section(self, title: str, words: str) -> str:
        return f"<h2>{title}</h2>\n" + (f"<p>{words}</p>\n" if words else "")

    def more(self, number: int) -> str:
        if number <= DETAILED:
            return ""
        rest = self.number(number - DETAILED)
        return f'<p class="quiet">{self.say(f"And {rest} more.", f"Et {rest} de plus.")}</p>\n'

    def footer(self) -> str:
        tags = "?utm_source=report&amp;utm_medium=tool&amp;utm_campaign=spreadsheet-map"
        about = self.say(
            "Made on this computer by Spreadsheet map, a free tool. Column names are shown; values are not. "
            "Two columns are the same list when at least half of the shorter one is in the other.",
            "Fait sur cet ordinateur par la Carte des tableurs, un outil gratuit. Les noms des colonnes sont affichés, "
            "pas les valeurs. Deux colonnes sont la même liste quand au moins la moitié de la plus courte est dans l'autre.",
        )
        offer = self.say(
            "Want one shared list instead? SJN Solutions connects tools so they talk to each other.",
            "Vous voulez plutôt une seule liste partagée? Solutions SJN relie vos outils pour qu'ils se parlent.",
        )
        call = self.say(
            "Book a free 30-minute call", "Réservez un appel gratuit de 30 minutes"
        )
        return (
            f'<footer><div class="in"><p>{offer} <a href="https://calendly.com/sjnsols/30-minute-intro-call{tags}">'
            f'{call}</a> · <a href="https://sjnsols.com/{tags}">sjnsols.com</a></p>\n'
            f'<p class="quiet">{about}</p></div></footer>\n'
        )


def text(words: str) -> str:
    return html.escape(words, quote=False)


def table(heads: list[str], rows: list[list[str]]) -> str:
    """The cells are HTML already."""
    top = "".join(f'<th scope="col">{head}</th>' for head in heads)
    lines = "".join(
        "<tr>"
        + "".join(
            f'<td class="n">{c}</td>' if "class=" in c else f"<td>{c}</td>" for c in row
        )
        + "</tr>\n"
        for row in rows
    )
    return f"<table><thead><tr>{top}</tr></thead>\n<tbody>{lines}</tbody></table>\n"


# ---------- command line ----------


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Map the spreadsheets of a folder. Your files are only read."
    )
    parser.add_argument(
        "folder",
        type=Path,
        nargs="?",
        default=Path(),
        help="the folder to look in (default: this one)",
    )
    parser.add_argument(
        "--out", type=Path, help="the page to write (default: spreadsheet-map.html)"
    )
    parser.add_argument(
        "--lang",
        choices=["en", "fr"],
        default="en",
        help="language of the page and the messages",
    )
    parser.add_argument("--force", action="store_true", help="replace an earlier page")
    options = parser.parse_args(argv)
    french = options.lang == "fr"
    output: Path = options.out or Path(
        "carte-des-tableurs.html" if french else "spreadsheet-map.html"
    )

    if not options.folder.is_dir():
        return stop(
            f"{options.folder} n'est pas un dossier."
            if french
            else f"{options.folder} is not a folder."
        )
    if output.exists() and not options.force:
        exists = f"{output} existe déjà : ajoutez --force pour le remplacer."
        return stop(
            exists if french else f"{output} already exists: add --force to replace it."
        )

    show("Lecture des fichiers..." if french else "Reading the files...")
    report = Report(build_map(options.folder), french)
    try:
        output.write_text(
            report.page(), encoding="utf-8", errors="replace", newline="\n"
        )
    except OSError as error:
        return stop(
            f"Impossible d'écrire {output} : {error}"
            if french
            else f"Could not write {output}: {error}"
        )
    show(f"{report.summary()}\n{report.headline()}.")
    show(f"Ouvrez {output}" if french else f"Open {output}")
    return 0


def show(message: str) -> None:
    """Prints, even in a terminal that doesn't know every letter."""
    encoding = sys.stdout.encoding or "utf-8"
    print(message.encode(encoding, errors="replace").decode(encoding))


def stop(message: str) -> int:
    show(message)
    return 1


if __name__ == "__main__":
    sys.exit(main())

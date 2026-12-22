"""Clean a QuickBooks Desktop export so that another accounting system can take it.

Reads a trial balance, an account listing (CSV or Excel) or an IIF list file, and writes two CSV files:
the clean accounts, with the number, name and parent of each one apart, and a report of every change.
The original file is never touched, and nothing leaves the computer.
"""

from __future__ import annotations

import argparse
import csv
import io
import re
import sys
import unicodedata
import zipfile
from collections.abc import Iterable, Iterator
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
from pathlib import Path
from xml.etree import ElementTree

MAX_FILE = 50 * 1024 * 1024
MAX_UNPACKED = 200 * 1024 * 1024  # a small workbook can unpack to gigabytes
HEADER_LINES = 30  # reports start with a few title lines
CENT = Decimal("0.01")

Row = tuple[int, list[str]]  # the line number in the file, then its cells


class Problem(Exception):
    """Something the person has to fix. Holds the message in English and in French."""

    def __init__(self, english: str, french: str) -> None:
        super().__init__(english)
        self.english = english
        self.french = french


class Words:
    """Picks the language of everything the tool writes."""

    def __init__(self, french: bool) -> None:
        self.french = french

    def __call__(self, english: str, french: str) -> str:
        return french if self.french else english


@dataclass
class Account:
    line: int
    label: str
    path: list[
        tuple[str, str]
    ]  # (number, name) of each parent, then of the account itself
    kind: str = ""
    description: str = ""
    active: bool | None = None
    debit: Decimal | None = None
    credit: Decimal | None = None
    balance: Decimal | None = None
    extra: dict[str, str] = field(default_factory=dict)

    @property
    def number(self) -> str:
        return self.path[-1][0]

    @property
    def name(self) -> str:
        return self.path[-1][1]

    @property
    def full_name(self) -> str:
        return ":".join(name for _, name in self.path)

    @property
    def parent(self) -> tuple[str, str]:
        return self.path[-2] if len(self.path) > 1 else ("", "")


@dataclass
class Export:
    """What a file held, whatever its format."""

    kind: str  # "trial balance", "list" or "iif"
    accounts: list[Account] = field(default_factory=list)
    titles: list[str] = field(default_factory=list)
    left_out: list[tuple[int, str]] = field(default_factory=list)
    total: tuple[Decimal, Decimal] | None = None
    non_posting: int = 0


# ---------- reading files ----------


def plain(text: str) -> str:
    """Lower case, without accents, single spaces: names are compared this way."""
    decomposed = unicodedata.normalize("NFD", text)
    letters = "".join(c for c in decomposed if not unicodedata.combining(c))
    return " ".join(letters.lower().split())


def decode(data: bytes) -> str:
    """QuickBooks and Excel save in UTF-8, UTF-16 or, most often, Windows-1252."""
    if data[:2] in (b"\xff\xfe", b"\xfe\xff"):
        return data.decode("utf-16", errors="replace")
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        return data.decode("cp1252", errors="replace")


def read_text(text: str) -> list[Row]:
    top = re.sub(r'"[^"]*"', "", "\n".join(text.splitlines()[:HEADER_LINES]))
    delimiter = max(",;\t", key=top.count)
    reader = csv.reader(io.StringIO(text, newline=""), delimiter=delimiter)
    rows: list[Row] = []
    start = 1
    for cells in reader:
        rows.append((start, [cell.strip() for cell in cells]))
        start = reader.line_num + 1
    return [(line, cells) for line, cells in rows if any(cells)]


class Workbook:
    """The cell values of an .xlsx file. Formulas and macros are never run."""

    MAIN = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    LINK = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"

    def __init__(self, data: bytes) -> None:
        self.archive = zipfile.ZipFile(io.BytesIO(data))
        self.budget = MAX_UNPACKED
        self.names = set(self.archive.namelist())
        shared = (
            self.xml("xl/sharedStrings.xml")
            if "xl/sharedStrings.xml" in self.names
            else None
        )
        self.strings = [self.text_of(item) for item in shared or ()]

    def xml(self, name: str) -> ElementTree.Element:
        with self.archive.open(name) as file:
            data = file.read(self.budget + 1)
        self.budget -= len(data)
        if self.budget < 0:
            raise Problem(
                "This workbook is too large.", "Ce classeur est trop volumineux."
            )
        # Excel never writes a DOCTYPE; one is only useful to an attack on the parser.
        if b"<!DOCTYPE" in data:
            raise ValueError("unexpected DOCTYPE")
        return ElementTree.fromstring(data)

    def text_of(self, item: ElementTree.Element) -> str:
        return "".join(t.text or "" for t in item.iter(f"{self.MAIN}t"))

    def sheets(self) -> Iterator[list[Row]]:
        """The rows of each sheet, in the order of the workbook."""
        links = {
            link.get("Id"): link.get("Target", "")
            for link in self.xml("xl/_rels/workbook.xml.rels")
        }
        for sheet in self.xml("xl/workbook.xml").iter(f"{self.MAIN}sheet"):
            target = links.get(sheet.get(self.LINK), "")
            name = target[1:] if target.startswith("/") else f"xl/{target}"
            if name in self.names:
                yield self.rows(self.xml(name))

    def rows(self, sheet: ElementTree.Element) -> list[Row]:
        rows: list[Row] = []
        for number, row in enumerate(sheet.iter(f"{self.MAIN}row"), 1):
            cells: dict[int, str] = {}
            for position, cell in enumerate(row.iter(f"{self.MAIN}c")):
                cells[self.column(cell.get("r"), position)] = self.value(cell)
            if any(cells.values()):
                line = [cells.get(i, "") for i in range(max(cells) + 1)]
                rows.append((int(row.get("r") or number), line))
        return rows

    @staticmethod
    def column(reference: str | None, position: int) -> int:
        letters = re.match(r"[A-Z]{1,3}", reference or "")
        if not letters:
            return position
        index = 0
        for letter in letters[0]:
            index = index * 26 + ord(letter) - 64
        return index - 1

    def value(self, cell: ElementTree.Element) -> str:
        if cell.get("t") == "inlineStr":
            return self.text_of(cell).strip()
        value = cell.findtext(f"{self.MAIN}v") or ""
        if cell.get("t") == "s":
            return self.strings[int(value)].strip()
        return value.strip()


def read_sheets(path: Path) -> Iterator[list[Row]]:
    """The tables a file may hold: one for a text file, one per sheet for a workbook."""
    if not path.is_file():
        raise Problem(f"{path}: file not found.", f"{path} : fichier introuvable.")
    if path.stat().st_size > MAX_FILE:
        raise Problem(
            "This file is too large (50 MB at most).",
            "Ce fichier est trop volumineux (50 Mo au plus).",
        )
    data = path.read_bytes()
    if data[:4] == b"\xd0\xcf\x11\xe0":
        raise Problem(
            "This is an older Excel file (.xls) or one with a password. Open it in Excel and save it as .xlsx.",
            "C'est un ancien fichier Excel (.xls) ou un fichier avec mot de passe. "
            "Ouvrez-le dans Excel et enregistrez-le en .xlsx.",
        )
    if data[:4] != b"PK\x03\x04":
        yield read_text(decode(data))
        return
    try:
        yield from Workbook(data).sheets()
    except (
        zipfile.BadZipFile,
        ElementTree.ParseError,
        KeyError,
        ValueError,
        IndexError,
        NotImplementedError,
    ) as error:
        raise Problem(
            "This Excel file could not be read. Open it in Excel, save it again as .xlsx or CSV, and retry.",
            "Ce fichier Excel n'a pas pu être lu. Ouvrez-le dans Excel, "
            "enregistrez-le de nouveau en .xlsx ou en CSV et réessayez.",
        ) from error


# ---------- understanding cells ----------

# QuickBooks writes "1510 · Truck". The dot often changes on the way: "Â·" and "�" are what is left of it
# after a file is opened with the wrong encoding.
NUMBERED = re.compile(r"(\d[\w.\-]*)\s*(?:·|•|∙|Â·|\ufffd)\s*(.*)")


def split_label(label: str) -> list[tuple[str, str]]:
    """ "1500 · Vehicles:1510 · Truck" becomes [("1500", "Vehicles"), ("1510", "Truck")]."""
    path = []
    for part in label.split(":"):
        match = NUMBERED.fullmatch(part.strip())
        path.append((match[1], match[2].strip()) if match else ("", part.strip()))
    return path


def parse_amount(text: str) -> Decimal | None:
    """Read "1,234.56", "1 234,56", "(12.00)" or "12.00-". None when the text is not an amount."""
    digits = re.sub(r"[\s$\u00a0\u202f]", "", text)
    negative = digits.startswith(("(", "-")) or digits.endswith("-")
    digits = digits.strip("()-")
    if "," in digits and "." in digits:
        thousands = "," if digits.rindex(",") < digits.rindex(".") else "."
        digits = digits.replace(thousands, "")
    elif re.fullmatch(r"\d{1,3}(,\d{3})+", digits):
        digits = digits.replace(",", "")
    digits = digits.replace(",", ".")
    try:
        amount = Decimal(digits)
    except InvalidOperation:
        return None
    if not amount.is_finite():
        return None
    return -amount if negative else amount


def amount_in(line: int, cell: str) -> Decimal | None:
    """The amount of a cell, to the cent; None when it is empty. Anything else stops the run."""
    if cell == "":
        return None
    amount = parse_amount(cell)
    if amount is None:
        raise Problem(
            f"line {line}: “{cell}” is not an amount, so nothing was written.",
            f"ligne {line} : « {cell} » n'est pas un montant; rien n'a été écrit.",
        )
    return amount.quantize(CENT)


# ---------- understanding tables ----------

ACCOUNT = {"account", "compte"}
NUMBER = {
    "accnt. #",
    "account #",
    "account number",
    "no de compte",
    "n° de compte",
    "numero de compte",
}
BALANCE = {"balance total", "balance", "solde total", "solde"}
DEBIT, CREDIT, TYPE, DESCRIPTION = {"debit"}, {"credit"}, {"type"}, {"description"}
TOTAL = re.compile(r"(grand )?total(aux| general)?")

# The keywords of an IIF file (Intuit's IIF Import Kit, "!ACCNT").
IIF_TYPES = {
    "AP": ("Accounts payable", "Comptes fournisseurs"),
    "AR": ("Accounts receivable", "Comptes clients"),
    "BANK": ("Bank", "Banque"),
    "CCARD": ("Credit card", "Carte de crédit"),
    "COGS": ("Cost of goods sold", "Coût des marchandises vendues"),
    "EQUITY": ("Equity", "Capitaux propres"),
    "EXEXP": ("Other expense", "Autres charges"),
    "EXINC": ("Other income", "Autres produits"),
    "EXP": ("Expense", "Charges"),
    "FIXASSET": ("Fixed asset", "Immobilisations"),
    "INC": ("Income", "Produits"),
    "LTLIAB": ("Long-term liability", "Passif à long terme"),
    "OASSET": ("Other asset", "Autres actifs"),
    "OCASSET": ("Other current asset", "Autres actifs à court terme"),
    "OCLIAB": ("Other current liability", "Autres passifs à court terme"),
}


def find(header: list[str], names: set[str]) -> int:
    """The position of the first column with one of these names, or -1."""
    return next((i for i, cell in enumerate(header) if plain(cell) in names), -1)


def cell_at(cells: list[str], position: int) -> str:
    return cells[position] if 0 <= position < len(cells) else ""


def understand(rows: list[Row], words: Words) -> Export | None:
    """Recognize what a table is and read it; None when it is something else."""
    for index, (_, cells) in enumerate(rows[:HEADER_LINES]):
        if cells[0] == "!ACCNT":
            return read_iif(rows, cells, words)
        if find(cells, DEBIT) > 0 and find(cells, CREDIT) > 0:
            return read_trial_balance(rows, index)
        if find(cells, ACCOUNT) >= 0 and find(cells, TYPE) >= 0:
            return read_list(rows, index)
    return None


def start_export(kind: str, rows: list[Row], header: int) -> Export:
    export = Export(kind)
    for line, cells in rows[: header + 1]:
        export.left_out.append((line, " ".join(filter(None, cells))))
    export.titles = [text for _, text in export.left_out[:-1]]
    return export


def is_total(label: str, seen: set[str]) -> bool:
    """A total line. "Total Comfort" is one only when an account "Comfort" came before it."""
    text = plain(label)
    return bool(TOTAL.fullmatch(text)) or (
        text.startswith("total ") and text[6:] in seen
    )


def read_trial_balance(rows: list[Row], header: int) -> Export:
    export = start_export("trial balance", rows, header)
    names = rows[header][1]
    debit, credit = find(names, DEBIT), find(names, CREDIT)
    seen: set[str] = set()
    for line, cells in rows[header + 1 :]:
        # Excel exports push subaccounts into the next columns: the label is the first one filled.
        label = next(filter(None, cells[: min(debit, credit)]), "")
        amounts = (
            amount_in(line, cell_at(cells, debit)),
            amount_in(line, cell_at(cells, credit)),
        )
        if label == "" or is_total(label, seen):
            export.left_out.append((line, " ".join(filter(None, cells))))
            if TOTAL.fullmatch(plain(label)):
                export.total = amounts[0] or Decimal(0), amounts[1] or Decimal(0)
            continue
        seen.add(plain(label))
        balance = (amounts[0] or Decimal(0)) - (amounts[1] or Decimal(0))
        export.accounts.append(
            Account(
                line,
                label,
                split_label(label),
                debit=amounts[0],
                credit=amounts[1],
                balance=balance,
            )
        )
    return export


def read_list(rows: list[Row], header: int) -> Export:
    export = start_export("list", rows, header)
    names = rows[header][1]
    account, number = find(names, ACCOUNT), find(names, NUMBER)
    kind, balance, description = (
        find(names, TYPE),
        find(names, BALANCE),
        find(names, DESCRIPTION),
    )
    used = {account, number, kind, balance, description}
    seen: set[str] = set()
    for line, cells in rows[header + 1 :]:
        label = cell_at(cells, account)
        if label == "" or is_total(label, seen):
            export.left_out.append((line, " ".join(filter(None, cells))))
            continue
        seen.add(plain(label))
        path = split_label(label)
        path[-1] = (path[-1][0] or cell_at(cells, number), path[-1][1])
        export.accounts.append(
            Account(
                line,
                label,
                path,
                kind=cell_at(cells, kind),
                description=cell_at(cells, description),
                balance=amount_in(line, cell_at(cells, balance)),
                extra={
                    name: cell_at(cells, i)
                    for i, name in enumerate(names)
                    if name and i not in used
                },
            )
        )
    return export


def read_iif(rows: list[Row], header: list[str], words: Words) -> Export:
    """An IIF file can hold many lists; only the chart of accounts is read."""
    export = Export("iif")
    records = []
    for line, cells in rows:
        if cells[0] == "ACCNT":
            records.append((line, dict(zip(header, cells, strict=False))))
    numbers = {
        record.get("NAME", ""): record.get("ACCNUM", "") for _, record in records
    }
    for line, record in records:
        name, keyword = record.get("NAME", ""), record.get("ACCNTTYPE", "")
        if keyword == "NONPOSTING":
            export.non_posting += 1
            export.left_out.append((line, name))
            continue
        parts = name.split(":")
        parents = [":".join(parts[: depth + 1]) for depth in range(len(parts))]
        export.accounts.append(
            Account(
                line,
                name,
                [
                    (numbers.get(full, ""), part)
                    for full, part in zip(parents, parts, strict=True)
                ],
                kind=words(*IIF_TYPES.get(keyword, (keyword, keyword))),
                description=record.get("DESC", ""),
                active=record.get("HIDDEN") != "Y",
                balance=amount_in(line, record.get("OBAMOUNT", "")),
            )
        )
    return export


def read_export(path: Path, words: Words) -> Export:
    empty = True
    for rows in read_sheets(path):
        empty = empty and not rows
        export = understand(rows, words)
        if export is None:
            continue
        if not export.accounts:
            raise Problem(
                "There are no accounts in this file.",
                "Il n'y a aucun compte dans ce fichier.",
            )
        return export
    if empty:
        raise Problem("This file is empty.", "Ce fichier est vide.")
    raise Problem(
        "This is neither a trial balance nor an account list: no line has the columns Debit and Credit, "
        "or Account and Type, and it is not an IIF file with accounts.",
        "Ce n'est ni une balance de vérification ni une liste de comptes : aucune ligne n'a les colonnes "
        "Débit et Crédit, ou Compte et Type, et ce n'est pas un fichier IIF avec des comptes.",
    )


# ---------- writing ----------


def money(amount: Decimal | None, words: Words) -> str:
    """An amount another program can read: 1234.56, or 1234,56 for a French spreadsheet."""
    if amount is None:
        return ""
    text = f"{amount:.2f}"
    return text.replace(".", ",") if words.french else text


def shown(amount: Decimal, words: Words) -> str:
    """An amount for a person: 1,234.56 or 1 234,56."""
    text = f"{amount:,.2f}"
    return text.replace(",", "\u00a0").replace(".", ",") if words.french else text


def safe(text: str) -> str:
    """Keep a spreadsheet from running a cell that looks like a formula. Amounts stay as they are."""
    if text[:1] in tuple("=+-@\t\r") and not re.fullmatch(r"-?\d+([.,]\d+)?", text):
        return f"'{text}"
    return text


def write_csv(path: Path, rows: Iterable[Iterable[str]], words: Words) -> None:
    # utf-8-sig adds the mark that makes Excel read the accents.
    with path.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.writer(file, delimiter=";" if words.french else ",")
        writer.writerows([safe(cell) for cell in row] for row in rows)


def clean_rows(export: Export, sign: int, words: Words) -> Iterator[list[str]]:
    header = [
        words("Number", "Numéro"),
        words("Name", "Nom"),
        words("Full name", "Nom complet"),
        words("Parent number", "Numéro du parent"),
        words("Parent", "Parent"),
        words("Level", "Niveau"),
    ]
    trial = export.kind == "trial balance"
    extras = list(export.accounts[0].extra)
    if trial:
        header += [words("Debit", "Débit"), words("Credit", "Crédit")]
    else:
        header += [words("Type", "Type"), words("Description", "Description")]
    if export.kind == "iif":
        header.append(words("Active", "Actif"))
    yield [*header, words("Balance", "Solde"), *extras]
    for account in export.accounts:
        row = [
            account.number,
            account.name,
            account.full_name,
            *account.parent,
            str(len(account.path)),
        ]
        if trial:
            row += [money(account.debit, words), money(account.credit, words)]
        else:
            row += [account.kind, account.description]
        if export.kind == "iif":
            row.append(words("Yes", "Oui") if account.active else words("No", "Non"))
        # A plain list doesn't say which side a balance is on, so its sign can't be changed.
        balance = account.balance
        if balance is not None and export.kind != "list":
            balance = balance * sign + 0  # adding 0 turns -0.00 into 0.00
        yield [*row, money(balance, words), *(account.extra[name] for name in extras)]


def change_rows(export: Export, words: Words) -> Iterator[list[str]]:
    yield [
        words("Line", "Ligne"),
        words("Account", "Compte"),
        words("What", "Quoi"),
        words("Before", "Avant"),
        words("After", "Après"),
    ]
    changes: list[tuple[int, list[str]]] = []
    for line, text in export.left_out:
        changes.append(
            (line, ["", words("Line left out", "Ligne laissée de côté"), text, ""])
        )
    for account in export.accounts:
        if account.label == account.name:
            continue
        after = " | ".join(filter(None, (account.number, account.name)))
        if len(account.path) > 1:
            after += words(" | under ", " | sous ") + " ".join(
                filter(None, account.parent)
            )
        changes.append(
            (
                account.line,
                [
                    account.name,
                    words("Account split", "Compte séparé"),
                    account.label,
                    after,
                ],
            )
        )
    for line, row in sorted(changes, key=lambda change: change[0]):
        yield [str(line), *row]


# ---------- the summary ----------


def summarize(export: Export, words: Words) -> Iterator[str]:
    """What was done and what to look at, in full sentences."""
    count = len(export.accounts)
    split = sum(account.label != account.name for account in export.accounts)
    titles = f" ({', '.join(export.titles)})" if export.titles else ""
    yield words(
        f"Accounts read: {count}{titles}. Split into number, name and parent: {split}.",
        f"Comptes lus : {count}{titles}. Séparés en numéro, nom et parent : {split}.",
    )
    if export.kind == "trial balance":
        yield from check_totals(export, words)
    if export.kind == "list" and any(
        account.balance is not None for account in export.accounts
    ):
        yield words(
            "This report doesn't say which side a balance is on, so the signs were left as they are. "
            "Use a trial balance or an IIF file for signed amounts.",
            "Ce rapport n'indique pas de quel côté est un solde : les signes n'ont pas été changés. "
            "Utilisez une balance de vérification ou un fichier IIF pour des montants signés.",
        )
    if export.non_posting:
        yield words(
            f"Left out, because QuickBooks keeps no money there (estimates, purchase orders): {export.non_posting}.",
            f"Laissés de côté, car QuickBooks n'y garde aucun montant (devis, bons de commande) : {export.non_posting}.",
        )
    yield from check_accounts(export.accounts, words)


def check_totals(export: Export, words: Words) -> Iterator[str]:
    debits = sum(
        (account.debit or Decimal(0) for account in export.accounts), Decimal(0)
    )
    credits = sum(
        (account.credit or Decimal(0) for account in export.accounts), Decimal(0)
    )
    totals = words(
        f"Debits {shown(debits, words)}, credits {shown(credits, words)}",
        f"Débits {shown(debits, words)}, crédits {shown(credits, words)}",
    )
    if debits == credits:
        yield totals + words(": they balance.", ". Ils sont égaux.")
    else:
        gap = shown(abs(debits - credits), words)
        yield (
            words("CHECK: ", "À VÉRIFIER : ")
            + totals
            + words(f", a difference of {gap}.", f", un écart de {gap}.")
        )
    if export.total == (debits, credits):
        yield words(
            "Same totals as the TOTAL line of the file.",
            "Mêmes totaux que la ligne TOTAL du fichier.",
        )
    elif export.total:
        said = words(" and ", " et ").join(
            shown(amount, words) for amount in export.total
        )
        yield words(
            f"CHECK: the TOTAL line says {said}. A line may be missing from the file.",
            f"À VÉRIFIER : la ligne TOTAL indique {said}. Il manque peut-être une ligne dans le fichier.",
        )
    both = [
        account.name for account in export.accounts if account.debit and account.credit
    ]
    if both:
        yield words(
            "CHECK: amounts on both sides for ",
            "À VÉRIFIER : montants des deux côtés pour ",
        ) + listed(both)


def check_accounts(accounts: list[Account], words: Words) -> Iterator[str]:
    holders: dict[str, list[str]] = {}
    for account in accounts:
        holders.setdefault(account.number, []).append(account.name)
    unnumbered = holders.pop("", [])
    if holders and unnumbered:
        one = len(unnumbered) == 1
        yield words(
            f"CHECK: {len(unnumbered)} account{' has' if one else 's have'} no number: {listed(unnumbered)}",
            f"À VÉRIFIER : {len(unnumbered)} compte{'' if one else 's'} sans numéro : {listed(unnumbered)}",
        )
    for number, names in holders.items():
        if len(names) > 1:
            yield words(
                f"CHECK: {number} is used by {len(names)} accounts: {listed(names)}",
                f"À VÉRIFIER : {number} sert à {len(names)} comptes : {listed(names)}",
            )
    known = {account.full_name for account in accounts}
    parents = dict.fromkeys(
        account.full_name.rpartition(":")[0] for account in accounts
    )
    missing = [parent for parent in parents if parent and parent not in known]
    if missing:
        one = len(missing) == 1
        yield words(
            f"{len(missing)} parent account{' is not a line of its own' if one else 's are not lines of their own'}: "
            f"{listed(missing)}. Create {'it' if one else 'them'} in the new system first.",
            f"{len(missing)} compte{'' if one else 's'} parent{'' if one else 's'} sans ligne à "
            f"{'lui' if one else 'eux'} : {listed(missing)}. Créez-{'le' if one else 'les'} d'abord dans le nouveau système.",
        )


def listed(names: list[str], limit: int = 8) -> str:
    more = len(names) - limit
    return ", ".join(names[:limit]) + (f" (+{more})" if more > 0 else "")


# ---------- command line ----------


def parse_arguments(arguments: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="qbd_clean.py",
        description="Clean a QuickBooks Desktop trial balance or account list. "
        "Writes <file>-clean.csv and <file>-changes.csv; the original is never changed.",
    )
    parser.add_argument("file", type=Path, help="the export: .iif, .csv or .xlsx")
    parser.add_argument(
        "--out", type=Path, help="folder for the results (default: next to the file)"
    )
    parser.add_argument(
        "--credits-positive",
        action="store_true",
        help="write credit balances as positive amounts (default: debits are positive, credits negative)",
    )
    parser.add_argument(
        "--lang", choices=("en", "fr"), default="en", help="language of the results"
    )
    parser.add_argument(
        "--force", action="store_true", help="replace the results of an earlier run"
    )
    return parser.parse_args(arguments)


def clean(options: argparse.Namespace, words: Words) -> None:
    export = read_export(options.file, words)
    folder: Path = options.out or options.file.parent
    folder.mkdir(parents=True, exist_ok=True)
    results = [
        (
            folder / f"{options.file.stem}-{words('clean', 'propre')}.csv",
            clean_rows(export, -1 if options.credits_positive else 1, words),
        ),
        (
            folder / f"{options.file.stem}-{words('changes', 'changements')}.csv",
            change_rows(export, words),
        ),
    ]
    existing = [path.name for path, _ in results if path.exists()]
    if existing and not options.force:
        raise Problem(
            f"{', '.join(existing)} already exists. Add --force to replace it.",
            f"{', '.join(existing)} existe déjà. Ajoutez --force pour le remplacer.",
        )
    for path, rows in results:
        write_csv(path, rows, words)
    for sentence in summarize(export, words):
        print(sentence)
    for path, _ in results:
        print(words(f"Written: {path}", f"Écrit : {path}"))


def main(arguments: list[str] | None = None) -> int:
    options = parse_arguments(arguments)
    words = Words(options.lang == "fr")
    # Windows terminals may use an encoding that lacks a character: never stop for that.
    for stream in (sys.stdout, sys.stderr):
        if isinstance(stream, io.TextIOWrapper):
            stream.reconfigure(errors="replace")
    try:
        clean(options, words)
    except Problem as problem:
        print(words(problem.english, problem.french), file=sys.stderr)
        return 1
    except OSError as error:
        print(
            words(
                f"Could not write or read: {error}",
                f"Lecture ou écriture impossible : {error}",
            ),
            file=sys.stderr,
        )
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

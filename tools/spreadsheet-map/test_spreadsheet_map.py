"""Tests for spreadsheet_map.py. Every name and number is made up."""

import contextlib
import io
import re
import shutil
import tempfile
import unittest
import zipfile
from collections.abc import Sequence
from pathlib import Path

import spreadsheet_map as tool

HERE = Path(__file__).parent
Cell = str | float | None

MAIN = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PACKAGE = "http://schemas.openxmlformats.org/package/2006/relationships"


def xlsx(
    sheets: dict[str, Sequence[Sequence[Cell]]],
    links: tuple[str, ...] = (),
    dates: tuple[int, ...] = (),
) -> bytes:
    """A small workbook. `links` are other workbooks its formulas read; `dates` are date columns."""
    files = {
        "xl/styles.xml": f'<styleSheet {MAIN}><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>'
    }
    names = relations = ""
    for index, (name, rows) in enumerate(sheets.items(), 1):
        names += f'<sheet name="{name}" sheetId="{index}" r:id="r{index}"/>'
        relations += (
            f'<Relationship Id="r{index}" Target="worksheets/sheet{index}.xml"/>'
        )
        lines = ""
        for number, row in enumerate(rows, 1):
            lines += f'<row r="{number}">'
            for column, value in enumerate(row):
                place = f"{chr(65 + column)}{number}"
                if isinstance(value, str):
                    lines += f'<c r="{place}" t="inlineStr"><is><t>{value}</t></is></c>'
                elif value is not None:
                    style = ' s="1"' if column in dates else ""
                    lines += f'<c r="{place}"{style}><v>{value}</v></c>'
            lines += "</row>"
        files[f"xl/worksheets/sheet{index}.xml"] = (
            f"<worksheet {MAIN}><sheetData>{lines}</sheetData></worksheet>"
        )
    files["xl/workbook.xml"] = (
        f'<workbook {MAIN} xmlns:r="{OFFICE}"><sheets>{names}</sheets></workbook>'
    )
    files["xl/_rels/workbook.xml.rels"] = (
        f'<Relationships xmlns="{PACKAGE}">{relations}</Relationships>'
    )
    for index, target in enumerate(links, 1):
        files[f"xl/externalLinks/_rels/externalLink{index}.xml.rels"] = (
            f'<Relationships xmlns="{PACKAGE}"><Relationship Id="r1" Target="{target}" TargetMode="External"/>'
            "</Relationships>"
        )
    return zip_of(files)


def zip_of(files: dict[str, str]) -> bytes:
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, content in files.items():
            archive.writestr(name, content)
    return data.getvalue()


PEOPLE = [
    "Ana Roy",
    "Luc Côté",
    "Eve Morin",
    "Noé Lavoie",
    "Zoé Gagné",
    "Kim Chan",
    "Sam Lee",
    "Léo Test",
]


class MapTest(unittest.TestCase):
    def setUp(self) -> None:
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name) / "office"
        self.folder.mkdir()

    def file(self, name: str, content: str | bytes) -> Path:
        path = self.folder / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content if isinstance(content, bytes) else content.encode())
        return path

    def column(self, name: str, header: str, values: list[str]) -> Path:
        return self.file(
            name,
            "\n".join(
                [
                    f"{header},Note",
                    *(f"{value},{name}{i}" for i, value in enumerate(values)),
                ]
            ),
        )

    def scan(self) -> tool.Map:
        return tool.build_map(self.folder)

    def run_tool(self, *arguments: str | Path) -> tuple[int, str]:
        printed = io.StringIO()
        with contextlib.redirect_stdout(printed), contextlib.redirect_stderr(printed):
            try:
                code = tool.main([str(argument) for argument in arguments])
            except SystemExit as stop:
                code = stop.code if isinstance(stop.code, int) else 1
        return code, printed.getvalue()


class SharedListTest(MapTest):
    def test_the_same_list_under_different_names(self) -> None:
        self.column("clients.csv", "Client", PEOPLE)
        self.column(
            "invoices.csv", "Bill to", [person.upper() for person in PEOPLE[:6]]
        )
        self.column(
            "other.csv", "Colour", ["red", "blue", "green", "black", "white", "pink"]
        )
        found = self.scan().lists
        self.assertEqual(len(found), 1)
        self.assertEqual(sorted(found[0].files), ["clients.csv", "invoices.csv"])
        self.assertEqual(sorted(found[0].headers), ["Bill to", "Client"])
        self.assertEqual(found[0].size, 8)

    def test_a_few_values_in_common_are_not_a_shared_list(self) -> None:
        self.column("a.csv", "Person", PEOPLE)
        self.column("b.csv", "Person", [*PEOPLE[:3], "P1", "P2", "P3", "P4", "P5"])
        self.column("c.csv", "Status", ["Open", "Closed"] * 10)
        self.column("d.csv", "Status", ["Open", "Closed"] * 10)
        self.assertEqual(self.scan().lists, [])

    def test_identifiers_count_but_quantities_amounts_and_dates_do_not(self) -> None:
        rows: Sequence[Sequence[Cell]] = [
            [4100 + i, i % 9 + 1, 10.5 * i, 46000 + i] for i in range(20)
        ]
        header: list[Cell] = ["Job", "Qty", "Amount", "Date"]
        self.file("jobs.xlsx", xlsx({"Jobs": [header, *rows]}, dates=(3,)))
        lines = [
            "Work order;Hours;Total;Day",
            *(
                f"{4100 + i};{i % 9 + 1};{10.5 * i};2026-11-{i + 1:02d}"
                for i in range(20)
            ),
        ]
        self.file("billing.csv", "\n".join(lines))
        found = self.scan().lists
        self.assertEqual(
            [sorted(shared.headers) for shared in found], [["Job", "Work order"]]
        )

    def test_dates_written_in_words_times_and_years_are_not_lists(self) -> None:
        for name in ("a.csv", "b.csv"):
            lines = [
                f"{i} déc. 2026;Dec {i}, 2026;{i}:30;{2010 + i};{name}{i}"
                for i in range(1, 12)
            ]
            self.file(
                name, "\n".join(["Date de livraison;Due;Start;Year;Note", *lines])
            )
        self.assertEqual(self.scan().lists, [])

    def test_a_copied_tab_does_not_hide_a_list_kept_on_other_tabs(self) -> None:
        products: Sequence[Sequence[Cell]] = [
            ["Product", "Size"],
            *[[f"P-{i}", f"{i} cm"] for i in range(10)],
        ]
        quotes: Sequence[Sequence[Cell]] = [
            ["Client", "Quote"],
            *[[person, f"Q{i}"] for i, person in enumerate(PEOPLE)],
        ]
        bills: Sequence[Sequence[Cell]] = [
            ["Bill to", "Invoice"],
            *[[person, f"F{i}"] for i, person in enumerate(PEOPLE)],
        ]
        self.file("quotes.xlsx", xlsx({"Quotes": quotes, "Products": products}))
        self.file("bills.xlsx", xlsx({"Bills": bills, "Products": products}))
        result = self.scan()
        self.assertEqual(
            [copy.places for copy in result.copies],
            [[("bills.xlsx", "Products"), ("quotes.xlsx", "Products")]],
        )
        self.assertEqual(
            [sorted(shared.headers) for shared in result.lists], [["Bill to", "Client"]]
        )

    def test_round_amounts_are_not_job_numbers(self) -> None:
        for name, header in (("a.csv", "Montant payé"), ("b.csv", "Total amount")):
            self.column(name, header, [str(1000 * i) for i in range(1, 12)])
        self.assertEqual(self.scan().lists, [])

    def test_a_workbook_saved_as_strict_open_xml(self) -> None:
        people = [["Name"], *[[person] for person in PEOPLE]]
        strict = io.BytesIO()
        with (
            zipfile.ZipFile(io.BytesIO(xlsx({"Staff": people}))) as source,
            zipfile.ZipFile(strict, "w") as target,
        ):
            for name in source.namelist():
                content = source.read(name).decode()
                content = content.replace(
                    "http://schemas.openxmlformats.org/spreadsheetml/2006",
                    "http://purl.oclc.org/ooxml/x",
                )
                target.writestr(
                    name,
                    content.replace(
                        OFFICE,
                        "http://purl.oclc.org/ooxml/officeDocument/relationships",
                    ),
                )
        self.file("strict.xlsx", strict.getvalue())
        self.column("staff.csv", "Employee", PEOPLE)
        self.assertEqual(len(self.scan().lists), 1)

    def test_a_list_kept_in_a_great_many_files(self) -> None:
        for i in range(120):
            self.column(f"month {i}.csv", "Client", PEOPLE)
        self.assertEqual(len(self.scan().lists[0].files), 120)

    def test_every_sheet_is_read(self) -> None:
        people: Sequence[Sequence[Cell]] = [["Name"], *[[person] for person in PEOPLE]]
        self.file("book.xlsx", xlsx({"Intro": [["Hello"]], "Staff": people}))
        self.column("staff.csv", "Employee", PEOPLE)
        found = self.scan().lists
        self.assertEqual(found[0].places[0], ("book.xlsx", "Staff", "Name"))


class CopyTest(MapTest):
    def lines(self, start: int, stop: int) -> str:
        return "\n".join(
            [
                "Client,Phone",
                *(f"Client {i},514-555-{i:04d}" for i in range(start, stop)),
            ]
        )

    def test_identical_files_and_near_copies_make_one_group(self) -> None:
        self.file("list.csv", self.lines(0, 40))
        self.file("backup/list.csv", self.lines(0, 40))
        self.file("list v2.csv", self.lines(2, 42))
        result = self.scan()
        self.assertEqual(len(result.copies), 1)
        group = result.copies[0]
        self.assertEqual(
            sorted(group.files), ["backup/list.csv", "list v2.csv", "list.csv"]
        )
        self.assertEqual((group.common, group.rows), (38, 40))
        # Copies share every column by nature: that is not reported a second time.
        self.assertEqual(result.lists, [])

    def test_the_order_of_the_rows_and_the_format_do_not_matter(self) -> None:
        rows = self.lines(0, 12).splitlines()
        self.file("a.csv", "\n".join(rows))
        self.file("b.csv", "\n".join([rows[0], *reversed(rows[1:])]).replace(",", ";"))
        self.assertEqual(len(self.scan().copies), 1)

    def test_two_different_lists_are_not_copies(self) -> None:
        self.file("a.csv", self.lines(0, 20))
        self.file("b.csv", self.lines(12, 32))
        self.assertEqual(self.scan().copies, [])


class LinkTest(MapTest):
    def test_workbooks_that_read_another_one(self) -> None:
        target = "file:///C:\\Office\\Prices%202026.xlsx"
        self.file("quote.xlsx", xlsx({"Quote": [["a"], ["b"]]}, links=(target,)))
        self.file("Prices 2026.xlsx", xlsx({"Prices": [["a"], ["c"]]}))
        self.file("old.xlsx", xlsx({"Old": [["a"], ["d"]]}, links=("Gone.xlsx",)))
        links = {(link.source, link.target, link.found) for link in self.scan().links}
        self.assertEqual(
            links,
            {
                ("quote.xlsx", "Prices 2026.xlsx", True),
                ("old.xlsx", "Gone.xlsx", False),
            },
        )


class BadFileTest(MapTest):
    def test_files_that_cannot_be_read_are_listed_with_the_reason(self) -> None:
        self.file("old.xls", b"\xd0\xcf\x11\xe0" + b"\0" * 100)
        self.file("broken.xlsx", b"PK\x03\x04 broken")
        damaged = bytearray(xlsx({"A": [[f"v{i}", str(i * 7919)] for i in range(500)]}))
        damaged[400:-900] = bytes(len(damaged) - 1300)
        self.file("damaged.xlsx", bytes(damaged))
        self.file(
            "entities.xlsx",
            zip_of(
                {
                    "xl/_rels/workbook.xml.rels": '<!DOCTYPE a [<!ENTITY x "ha">]><a>&x;</a>'
                }
            ),
        )
        self.file(
            "bomb.xlsx",
            zip_of({"xl/_rels/workbook.xml.rels": " " * (tool.MAX_UNPACKED + 1)}),
        )
        self.file("quote.csv", 'a,b\n"never closed,1\n')
        self.file("empty.csv", "")
        self.file("~$open.xlsx", b"lock file")
        self.file("notes.txt", "not a spreadsheet")
        result = self.scan()
        self.assertEqual(
            {name: reason[0].split(":")[0] for name, reason in result.unread.items()},
            {
                "old.xls": "Older Excel format, or a password",
                "damaged.xlsx": "Damaged, or not a spreadsheet",
                "broken.xlsx": "Damaged, or not a spreadsheet",
                "entities.xlsx": "Damaged, or not a spreadsheet",
                "bomb.xlsx": "Too large",
            },
        )
        self.assertEqual(result.files, 7)

    def test_encodings_and_accents(self) -> None:
        text = "\n".join(["Employé", *PEOPLE])
        self.file("utf8.csv", text)
        self.file("windows.csv", ("X;" + text.replace("\n", "\nx;")).encode("cp1252"))
        self.file("utf16.csv", ("Y\t" + text.replace("\n", "\ny\t")).encode("utf-16"))
        shared = self.scan().lists[0]
        self.assertEqual(len(shared.files), 3)

    def test_a_folder_that_leads_outside_is_not_followed(self) -> None:
        outside = self.folder.parent / "outside"
        outside.mkdir()
        (outside / "secret.csv").write_text("a\nb\n", encoding="utf-8")
        try:
            (self.folder / "link").symlink_to(outside, target_is_directory=True)
        except OSError:
            self.skipTest("this system doesn't let the test make links")
        self.assertEqual(self.scan().files, 0)


class ReportTest(MapTest):
    def test_the_report_of_the_sample_folder(self) -> None:
        output = self.folder.parent / "map.html"
        code, printed = self.run_tool(HERE / "samples" / "office", "--out", output)
        self.assertEqual(code, 0, printed)
        self.assertIn("6 spreadsheets", printed)
        page = output.read_text(encoding="utf-8")
        self.assertIn("2 lists are kept in more than one file", page)
        for text in (
            "customers.csv",
            "jobs 2026.csv",
            "old/customers (copy).csv",
            "Nom du client",
            "11 of 12 rows",
        ):
            self.assertIn(text, page)
        self.assertNotIn(
            "Boulangerie", page, "values from the files don't belong in the report"
        )
        self.assertEqual(
            page, (HERE / "samples" / "map.html").read_text(encoding="utf-8")
        )

    def test_a_report_in_french(self) -> None:
        output = self.folder.parent / "carte.html"
        code, _ = self.run_tool(
            HERE / "samples" / "office", "--out", output, "--lang", "fr"
        )
        self.assertEqual(code, 0)
        page = output.read_text(encoding="utf-8")
        self.assertIn('<html lang="fr">', page)
        self.assertIn("2 listes se trouvent dans plus d'un fichier", page)

    def test_hostile_names_stay_text_and_nothing_is_loaded_from_outside(self) -> None:
        header = "<img src=x onerror=alert(1)>"
        self.column("a&b.csv", header, PEOPLE)
        self.column("c.csv", header, PEOPLE)
        output = self.folder.parent / "map.html"
        self.run_tool(self.folder, "--out", output)
        page = output.read_text(encoding="utf-8")
        self.assertNotIn("<img", page)
        self.assertIn("&lt;img src=x onerror=alert(1)&gt;", page)
        self.assertIn("a&amp;b.csv", page)
        self.assertNotRegex(page, r"<script|<link|url\(|@import")
        self.assertIn("default-src 'none'", page)
        self.assertEqual(
            re.findall(r'href="(?!https://(?:calendly\.com|sjnsols\.com)/)', page), []
        )

    def test_nothing_shared_says_so(self) -> None:
        self.column("a.csv", "Person", PEOPLE)
        output = self.folder.parent / "map.html"
        self.run_tool(self.folder, "--out", output)
        self.assertIn(
            "No list is kept in two places", output.read_text(encoding="utf-8")
        )

    def test_wrong_folders_and_existing_reports(self) -> None:
        code, printed = self.run_tool(self.folder / "missing")
        self.assertEqual(code, 1)
        self.assertIn("not a folder", printed)
        output = self.folder.parent / "map.html"
        output.write_text("mine", encoding="utf-8")
        code, printed = self.run_tool(self.folder, "--out", output)
        self.assertEqual(code, 1)
        self.assertIn("--force", printed)
        self.assertEqual(output.read_text(encoding="utf-8"), "mine")

    def test_the_files_are_only_read(self) -> None:
        folder = self.folder.parent / "copy"
        shutil.copytree(HERE / "samples" / "office", folder)
        before = {
            path: path.read_bytes() for path in folder.rglob("*") if path.is_file()
        }
        self.run_tool(folder, "--out", self.folder.parent / "map.html")
        self.assertEqual(
            before,
            {path: path.read_bytes() for path in folder.rglob("*") if path.is_file()},
        )


if __name__ == "__main__":
    unittest.main()

"""Tests for qbd_clean.py. Every account and amount is made up."""

import contextlib
import csv
import io
import tempfile
import unittest
import zipfile
from pathlib import Path

import qbd_clean

HERE = Path(__file__).parent
Rows = list[dict[str, str]]


def run(*arguments: str | Path) -> tuple[int, str]:
    """Run the command line; return its exit code and everything it printed."""
    printed = io.StringIO()
    with contextlib.redirect_stdout(printed), contextlib.redirect_stderr(printed):
        try:
            code = qbd_clean.main([str(argument) for argument in arguments])
        except SystemExit as stop:
            code = stop.code if isinstance(stop.code, int) else 1
    return code, printed.getvalue()


def read_csv(path: Path, delimiter: str = ",") -> Rows:
    with path.open(encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file, delimiter=delimiter))


def xlsx(rows: list[list[str | float | None]]) -> bytes:
    """A small workbook, so that no binary file lives in the repository."""
    strings: list[str] = []
    lines = []
    for number, row in enumerate(rows, 1):
        cells = []
        for column, value in enumerate(row):
            place = f"{chr(65 + column)}{number}"
            if isinstance(value, str):
                strings.append(value.replace("&", "&amp;"))
                cells.append(f'<c r="{place}" t="s"><v>{len(strings) - 1}</v></c>')
            elif value is not None:
                cells.append(f'<c r="{place}"><v>{value}</v></c>')
        lines.append(f'<row r="{number}">{"".join(cells)}</row>')
    main = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    office = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    package = "http://schemas.openxmlformats.org/package/2006/relationships"
    shared = "".join(f"<si><t>{text}</t></si>" for text in strings)
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w", zipfile.ZIP_DEFLATED) as book:
        book.writestr(
            "xl/workbook.xml",
            f'<workbook {main} xmlns:r="{office}"><sheets>'
            '<sheet name="Tips" sheetId="1" r:id="r1"/><sheet name="Sheet1" sheetId="2" r:id="r2"/>'
            "</sheets></workbook>",
        )
        book.writestr(
            "xl/_rels/workbook.xml.rels",
            f'<Relationships xmlns="{package}"><Relationship Id="r1" Target="worksheets/sheet1.xml"/>'
            '<Relationship Id="r2" Target="/xl/worksheets/sheet2.xml"/></Relationships>',
        )
        book.writestr(
            "xl/worksheets/sheet1.xml", f"<worksheet {main}><sheetData/></worksheet>"
        )
        book.writestr(
            "xl/worksheets/sheet2.xml",
            f"<worksheet {main}><sheetData>{''.join(lines)}</sheetData></worksheet>",
        )
        book.writestr("xl/sharedStrings.xml", f"<sst {main}>{shared}</sst>")
    return data.getvalue()


class CleanerTest(unittest.TestCase):
    def setUp(self) -> None:
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)

    def file(self, name: str, content: str | bytes) -> Path:
        path = self.folder / name
        path.write_bytes(content if isinstance(content, bytes) else content.encode())
        return path

    def clean(self, path: Path, *options: str) -> tuple[Rows, str]:
        code, printed = run(path, "--out", self.folder, *options)
        self.assertEqual(code, 0, printed)
        return read_csv(self.folder / f"{path.stem}-clean.csv"), printed

    def refuse(self, path: Path, message: str, *options: str) -> None:
        code, printed = run(path, "--out", self.folder, *options)
        self.assertEqual(code, 1, printed)
        self.assertIn(message, printed)
        self.assertNotIn("Traceback", printed)
        self.assertEqual(list(self.folder.glob("*-clean.csv")), [])


class TrialBalanceTest(CleanerTest):
    def test_numbers_names_and_parents_are_separated(self) -> None:
        rows, _ = self.clean(HERE / "samples" / "trial-balance.csv")
        self.assertEqual(len(rows), 13)
        self.assertEqual(
            rows[2],
            {
                "Number": "1510",
                "Name": "Truck",
                "Full name": "Vehicles:Truck",
                "Parent number": "1500",
                "Parent": "Vehicles",
                "Level": "2",
                "Debit": "32000.00",
                "Credit": "",
                "Balance": "32000.00",
            },
        )
        self.assertEqual(
            (rows[12]["Number"], rows[12]["Name"], rows[12]["Level"]),
            ("", "Suspense", "1"),
        )

    def test_one_sign_convention(self) -> None:
        path = HERE / "samples" / "trial-balance.csv"
        rows, _ = self.clean(path)
        self.assertEqual(rows[4]["Balance"], "-4115.25")
        rows, _ = self.clean(path, "--credits-positive", "--force")
        self.assertEqual(
            (rows[0]["Balance"], rows[4]["Balance"]), ("-18250.40", "4115.25")
        )

    def test_the_summary_proves_that_nothing_was_lost(self) -> None:
        _, printed = self.clean(HERE / "samples" / "trial-balance.csv")
        self.assertIn("Accounts read: 13", printed)
        self.assertIn("Debits 120,899.80, credits 120,899.80: they balance.", printed)
        self.assertIn("Same totals as the TOTAL line of the file.", printed)
        self.assertIn("Dec 31, 26", printed)
        self.assertIn("1 account has no number", printed)

    def test_totals_that_do_not_agree_are_pointed_out(self) -> None:
        path = self.file(
            "tb.csv",
            '"","Debit","Credit"\n"1 · A","10.00",""\n"2 · B","","9.00"\n"TOTAL","10.00","10.00"\n',
        )
        code, printed = run(path, "--out", self.folder)
        self.assertEqual(code, 0)
        self.assertIn("difference of 1.00", printed)
        self.assertIn("TOTAL line says 10.00 and 10.00", printed)

    def test_every_change_is_in_the_report(self) -> None:
        self.clean(HERE / "samples" / "trial-balance.csv")
        report = read_csv(self.folder / "trial-balance-changes.csv")
        self.assertIn(
            {
                "Line": "5",
                "Account": "Truck",
                "What": "Account split",
                "Before": "1500 · Vehicles:1510 · Truck",
                "After": "1510 | Truck | under 1500 Vehicles",
            },
            report,
        )
        self.assertEqual(
            [row["Line"] for row in report if row["What"] == "Line left out"],
            ["1", "2", "16"],
        )

    def test_a_french_file(self) -> None:
        content = (
            "Balance de vérification;;\r\n;31 déc. 2026;\r\n;Débit;Crédit\r\n"
            "1000 · Encaisse;1 234,50;\r\n2200 · Taxes:2220 · TVQ;;1\xa0234,50\r\nTOTAL;1 234,50;1 234,50\r\n"
        )
        path = self.file("balance.csv", content.encode("cp1252"))
        code, printed = run(path, "--out", self.folder, "--lang", "fr")
        self.assertEqual(code, 0, printed)
        self.assertIn("Ils sont égaux", printed)
        rows = read_csv(self.folder / "balance-propre.csv", ";")
        self.assertEqual(rows[1]["Nom complet"], "Taxes:TVQ")
        self.assertEqual(rows[1]["Solde"], "-1234,50")

    def test_an_excel_file(self) -> None:
        rows: list[list[str | float | None]] = [
            [None, "Dec 31, 26", None],
            [None, "Debit", "Credit"],
            ["1000 · R&D", 0.1 + 0.2, None],
            ["2000 · Loan", None, 0.3],
            ["TOTAL", 0.3, 0.3],
        ]
        cleaned, printed = self.clean(self.file("tb.xlsx", xlsx(rows)))
        self.assertEqual([row["Name"] for row in cleaned], ["R&D", "Loan"])
        self.assertEqual(cleaned[0]["Debit"], "0.30")
        self.assertIn("they balance", printed)

    def test_subaccounts_pushed_into_the_next_columns(self) -> None:
        path = self.file(
            "tb.csv",
            ",,,Debit,Credit\n1500 · Vehicles,,,,\n,1510 · Truck,,5.00,\n,,Suspense,,5.00\n",
        )
        rows, _ = self.clean(path)
        self.assertEqual(
            [row["Name"] for row in rows], ["Vehicles", "Truck", "Suspense"]
        )

    def test_an_account_on_both_sides_is_kept_and_named(self) -> None:
        path = self.file("tb.csv", ",Debit,Credit\n1 · A,5.00,2.00\n2 · B,,3.00\n")
        rows, printed = self.clean(path)
        self.assertEqual(rows[0]["Balance"], "3.00")
        self.assertIn("both sides", printed)


class AccountListTest(CleanerTest):
    def test_an_iif_export(self) -> None:
        rows, printed = self.clean(HERE / "samples" / "accounts.iif")
        self.assertEqual(
            rows[2],
            {
                "Number": "1510",
                "Name": "Truck",
                "Full name": "Vehicles:Truck",
                "Parent number": "1500",
                "Parent": "Vehicles",
                "Level": "2",
                "Type": "Fixed asset",
                "Description": "",
                "Active": "Yes",
                "Balance": "32000.00",
            },
        )
        self.assertEqual(
            (rows[0]["Name"], rows[0]["Description"]),
            ("Compte chèques", "Compte d'exploitation"),
        )
        self.assertEqual(
            (rows[3]["Type"], rows[3]["Balance"]), ("Accounts payable", "-4115.25")
        )
        self.assertEqual(rows[4]["Active"], "No")
        # Estimates are not a real account: QuickBooks keeps no money there.
        self.assertEqual(len(rows), 5)
        self.assertIn("purchase orders): 1.", printed)

    def test_an_account_listing_report(self) -> None:
        path = self.file(
            "list.csv",
            "Account,Type,Balance Total,Description,Accnt. #,Tax Line\n"
            '1000 · Chequing,Bank,"1,250.00",Main,1000,<Unassigned>\n'
            "2200 · Taxes:2210 · GST,Other Current Liability,612.50,,2210,<Unassigned>\n",
        )
        rows, printed = self.clean(path)
        self.assertEqual(
            (rows[1]["Number"], rows[1]["Name"], rows[1]["Parent number"]),
            ("2210", "GST", "2200"),
        )
        self.assertEqual(rows[1]["Tax Line"], "<Unassigned>")
        # The report doesn't say which side a balance is on, so the sign isn't touched.
        self.assertEqual(rows[1]["Balance"], "612.50")
        self.assertIn("signs were left as they are", printed)

    def test_the_same_number_twice_is_pointed_out(self) -> None:
        path = self.file("list.csv", "Account,Type\n1000 · A,Bank\n1000 · B,Bank\n")
        _, printed = self.clean(path)
        self.assertIn("1000 is used by 2 accounts: A, B", printed)

    def test_a_parent_that_is_not_in_the_file_is_pointed_out(self) -> None:
        path = self.file("list.csv", "Account,Type\nVehicles:Truck,Fixed Asset\n")
        _, printed = self.clean(path)
        self.assertIn("1 parent account is not a line of its own: Vehicles", printed)


class LabelTest(unittest.TestCase):
    def test_labels(self) -> None:
        for label, expected in {
            "1000 · Cash": [("1000", "Cash")],
            "1000·Cash": [("1000", "Cash")],
            "1000 • Cash": [("1000", "Cash")],
            "1000 Â· Cash": [("1000", "Cash")],
            "1000 \ufffd Cash": [("1000", "Cash")],
            "10-100.5 · Cash": [("10-100.5", "Cash")],
            "Cash": [("", "Cash")],
            "2026 Loan": [("", "2026 Loan")],
            "401 (k) · Match": [("", "401 (k) · Match")],
            "A:B": [("", "A"), ("", "B")],
            "1 · A:B:3 · C": [("1", "A"), ("", "B"), ("3", "C")],
            "1000 ·": [("1000", "")],
        }.items():
            with self.subTest(label=label):
                self.assertEqual(qbd_clean.split_label(label), expected)

    def test_amounts(self) -> None:
        for text, expected in {
            "1,234.56": "1234.56",
            "1 234,56": "1234.56",
            "1.234,56": "1234.56",
            "(12.00)": "-12.00",
            "-12": "-12",
            "12.00-": "-12.00",
            "$1,234.50": "1234.50",
            "1,234": "1234",
            "0,5": "0.5",
            "": "None",
            "n/a": "None",
        }.items():
            with self.subTest(text=text):
                self.assertEqual(str(qbd_clean.parse_amount(text)), expected)


class BadInputTest(CleanerTest):
    def test_files_that_cannot_be_used(self) -> None:
        self.refuse(self.file("empty.csv", ""), "empty")
        self.refuse(
            self.file("other.csv", "Name,Phone\nA,1\n"),
            "neither a trial balance nor an account list",
        )
        self.refuse(
            self.file("old.xls", b"\xd0\xcf\x11\xe0" + b"\0" * 600), "save it as .xlsx"
        )
        self.refuse(self.file("not.xlsx", b"PK\x03\x04 broken"), "could not be read")
        self.refuse(
            self.file("words.xlsx", self.zip_of({"word/document.xml": "<a/>"})),
            "could not be read",
        )
        self.refuse(self.file("header.csv", ",Debit,Credit\n"), "no accounts")
        self.refuse(self.folder / "missing.csv", "not found")

    def test_an_amount_that_cannot_be_read_stops_everything(self) -> None:
        path = self.file("tb.csv", ",Debit,Credit\n1 · A,ten,\n")
        self.refuse(path, "line 2: “ten” is not an amount")

    def test_a_workbook_that_unpacks_to_something_huge(self) -> None:
        bomb = self.zip_of({"xl/sharedStrings.xml": " " * (qbd_clean.MAX_UNPACKED + 1)})
        self.refuse(self.file("bomb.xlsx", bomb), "too large")

    def test_a_workbook_with_entities(self) -> None:
        laughs = '<!DOCTYPE a [<!ENTITY x "ha">]><workbook>&x;</workbook>'
        self.refuse(
            self.file("entities.xlsx", self.zip_of({"xl/workbook.xml": laughs})),
            "could not be read",
        )

    def test_formulas_are_neutralized_and_amounts_are_not(self) -> None:
        path = self.file(
            "tb.csv", ",Debit,Credit\n=cmd|' /C calc'!A0,,5.00\n+1 · @x,5.00,\n"
        )
        self.clean(path)
        text = (self.folder / "tb-clean.csv").read_text(encoding="utf-8-sig")
        self.assertIn("'=cmd|", text)
        self.assertIn(",-5.00", text)
        report = (self.folder / "tb-changes.csv").read_text(encoding="utf-8-sig")
        self.assertNotRegex(report, r'(^|,)"?[=@+]')

    def test_files_are_not_replaced_without_asking(self) -> None:
        path = self.file("tb.csv", ",Debit,Credit\n1 · A,1.00,\n2 · B,,1.00\n")
        self.clean(path)
        code, printed = run(path, "--out", self.folder)
        self.assertEqual(code, 1)
        self.assertIn("--force", printed)
        self.clean(path, "--force")

    @staticmethod
    def zip_of(files: dict[str, str]) -> bytes:
        data = io.BytesIO()
        with zipfile.ZipFile(data, "w", zipfile.ZIP_DEFLATED) as archive:
            for name, content in files.items():
                archive.writestr(name, content)
        return data.getvalue()


if __name__ == "__main__":
    unittest.main()

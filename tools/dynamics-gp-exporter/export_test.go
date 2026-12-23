package main

import (
	"database/sql/driver"
	"encoding/csv"
	"flag"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"
)

var update = flag.Bool("update", false, "rewrite the files in samples/")

func text(s string, width int) string { return s + strings.Repeat(" ", max(0, width-len(s))) }

func day(year int, month time.Month, d int) time.Time {
	return time.Date(year, month, d, 0, 0, 0, 0, time.UTC)
}

// demoCompany is a tiny made-up company with the traps of a real one: padded text, 1900-01-01 for "no
// date", account numbers hidden behind an index, codes, a formula, accents, a line break, a card number.
func demoCompany() *fakeGP {
	return &fakeGP{tables: map[string]fakeTable{
		"RM00101": {
			columns: []column{
				{"CUSTNMBR", "char"}, {"CUSTNAME", "char"}, {"CUSTCLAS", "char"}, {"ADDRESS1", "char"}, {"CITY", "char"},
				{"STATE", "char"}, {"ZIP", "char"}, {"PHONE1", "char"}, {"CRCRDNUM", "char"}, {"FRSTINDT", "datetime"},
				{"INACTIVE", "tinyint"}, {"CRLMTAMT", "numeric"}, {"KPDSTHST", "tinyint"}, {"DEX_ROW_ID", "int"},
			},
			rows: [][]driver.Value{
				{text("DEMO001", 15), text("Boulangerie Démo", 65), text("RETAIL", 15), text("12 rue Exemple\r\nBureau 3", 61),
					text("Québec", 35), text("QC", 29), text("G1R 4P5", 11), text("41855501170000", 21), text("4111111111111111", 21),
					day(2019, 3, 4), int64(0), []byte("5000.00000"), int64(1), int64(1)},
				{text("DEMO002", 15), text(`Garage "Test", inc.`, 65), text("", 15), text("=HYPERLINK(1)", 61),
					text("Laval", 35), text("QC", 29), text("H7N 1A1", 11), text("", 21), text("", 21),
					day(1900, 1, 1), int64(1), []byte("-0.50000"), int64(1), int64(2)},
			},
		},
		"GL00105": {
			columns: []column{{"ACTINDX", "int"}, {"ACTNUMST", "char"}, {"DEX_ROW_ID", "int"}},
			rows: [][]driver.Value{
				{int64(7), text("000-1100-00", 129), int64(1)},
				{int64(9), text("000-4100-01", 129), int64(2)},
			},
		},
		"GL20000": {
			columns: []column{
				{"OPENYEAR", "smallint"}, {"JRNENTRY", "int"}, {"REFRENCE", "char"}, {"TRXDATE", "datetime"},
				{"ACTINDX", "int"}, {"DEBITAMT", "numeric"}, {"CRDTAMNT", "numeric"}, {"DEX_ROW_ID", "int"},
			},
			rows: [][]driver.Value{
				{int64(2026), int64(301), text("Vente", 31), day(2026, 11, 3), int64(7), []byte("114.98000"), []byte(".00000"), int64(1)},
				{int64(2026), int64(301), text("Vente", 31), day(2026, 11, 3), int64(9), []byte(".00000"), []byte("114.98000"), int64(2)},
				{int64(2026), int64(302), text("-", 31), day(2026, 11, 4), int64(99), []byte("1.00000"), []byte(".00000"), int64(3)},
			},
		},
		"SOP30200": {
			columns: []column{{"SOPTYPE", "smallint"}, {"SOPNUMBE", "char"}, {"DOCDATE", "datetime"}, {"DOCAMNT", "numeric"}},
			rows: [][]driver.Value{
				{int64(3), text("INV0001", 21), day(2026, 11, 3), []byte("114.98000")},
				{int64(4), text("RTN0001", 21), day(2026, 11, 9), []byte("20.00000")},
				{int64(44), text("ODD0001", 21), day(2026, 11, 9), []byte("0.00000")},
			},
		},
	}}
}

func exportDemo(t *testing.T, gp *fakeGP, options exportOptions) (string, []tableResult) {
	t.Helper()
	if options.Dir == "" {
		options.Dir = filepath.Join(t.TempDir(), "out")
	}
	results, err := exportCompany(t.Context(), gp.open(t), options)
	if err != nil {
		t.Fatal(err)
	}
	return options.Dir, results
}

func readCSV(t *testing.T, path string) [][]string {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	content, found := strings.CutPrefix(string(data), "\ufeff")
	if !found {
		t.Errorf("%s: no byte-order mark, Excel would break the accents", path)
	}
	records, err := csv.NewReader(strings.NewReader(content)).ReadAll()
	if err != nil {
		t.Fatal(err)
	}
	return records
}

// column returns the cells under a name in the header row.
func cells(t *testing.T, records [][]string, name string) []string {
	t.Helper()
	for i, header := range records[0] {
		if header == name {
			values := make([]string, 0, len(records)-1)
			for _, record := range records[1:] {
				values = append(values, record[i])
			}
			return values
		}
	}
	t.Fatalf("no column %q in %q", name, records[0])
	return nil
}

func expect(t *testing.T, got []string, want ...string) {
	t.Helper()
	if strings.Join(got, "|") != strings.Join(want, "|") {
		t.Errorf("got %q, want %q", got, want)
	}
}

func TestCustomersComeOutReadable(t *testing.T) {
	dir, _ := exportDemo(t, demoCompany(), exportOptions{})
	customers := readCSV(t, filepath.Join(dir, "customers.csv"))
	expect(t, cells(t, customers, "Customer Number"), "DEMO001", "DEMO002")
	expect(t, cells(t, customers, "Customer Name"), "Boulangerie Démo", `Garage "Test", inc.`)
	expect(t, cells(t, customers, "Address 1"), "12 rue Exemple\nBureau 3", "'=HYPERLINK(1)")
	// 1900-01-01 is how GP stores an empty date.
	expect(t, cells(t, customers, "First Invoice Date"), "2019-03-04", "")
	expect(t, cells(t, customers, "Credit Limit Amount"), "5000", "-0.5")
	// A column whose meaning isn't confirmed keeps its GP name.
	expect(t, cells(t, customers, "KPDSTHST"), "1", "1")
}

func TestLedgerEntriesCarryTheAccountNumber(t *testing.T) {
	dir, _ := exportDemo(t, demoCompany(), exportOptions{})
	ledger := readCSV(t, filepath.Join(dir, "ledger-open-years.csv"))
	expect(t, cells(t, ledger, "Account Index"), "7", "9", "99")
	expect(t, cells(t, ledger, "Account Number"), "000-1100-00", "000-4100-01", "")
	expect(t, cells(t, ledger, "Debit Amount"), "114.98", "0", "1")
}

func TestCodesAreExplainedNextToTheirNumber(t *testing.T) {
	dir, _ := exportDemo(t, demoCompany(), exportOptions{})
	sales := readCSV(t, filepath.Join(dir, "sales-documents-history.csv"))
	expect(t, cells(t, sales, "SOP Type"), "3", "4", "44")
	expect(t, cells(t, sales, "SOP Type (meaning)"), "Invoice", "Return", "")
}

func TestCardNumbersAndPasswordsStayBehind(t *testing.T) {
	dir, results := exportDemo(t, demoCompany(), exportOptions{Sensitive: true})
	data, err := os.ReadFile(filepath.Join(dir, "customers.csv"))
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(data), "4111") {
		t.Error("a card number was exported")
	}
	if got := results[0].LeftOut; len(got) != 1 || got[0] != "CRCRDNUM" {
		t.Errorf("left out %q, want CRCRDNUM to be reported", got)
	}
}

func TestPersonalNumbersNeedTheFlag(t *testing.T) {
	gp := &fakeGP{tables: map[string]fakeTable{"PM00200": {
		columns: []column{{"VENDORID", "char"}, {"TXIDNMBR", "char"}},
		rows:    [][]driver.Value{{"V1", "123456782"}},
	}}}
	dir, _ := exportDemo(t, gp, exportOptions{})
	if header := readCSV(t, filepath.Join(dir, "vendors.csv"))[0]; len(header) != 1 {
		t.Errorf("header %q should hold the vendor only", header)
	}
	dir, _ = exportDemo(t, gp, exportOptions{Sensitive: true})
	if header := readCSV(t, filepath.Join(dir, "vendors.csv"))[0]; len(header) != 2 {
		t.Errorf("header %q should hold the tax number too", header)
	}
}

func TestEveryTaxNumberNeedsTheFlag(t *testing.T) {
	gp := &fakeGP{tables: map[string]fakeTable{"RM00101": {
		columns: []column{{"CUSTNMBR", "char"}, {"TXRGNNUM", "char"}, {"TAXEXMT1", "char"}, {"TAXEXMT2", "char"}},
		rows:    [][]driver.Value{{"C1", "123456789RT0001", "EX-1", "EX-2"}},
	}}}
	dir, results := exportDemo(t, gp, exportOptions{})
	if header := readCSV(t, filepath.Join(dir, "customers.csv"))[0]; len(header) != 1 {
		t.Errorf("header %q should hold the customer only", header)
	}
	if got := results[0].LeftOut; len(got) != 3 {
		t.Errorf("left out %q, want the three tax numbers to be reported", got)
	}
}

func TestExactKeepsTextAsItIs(t *testing.T) {
	dir, _ := exportDemo(t, demoCompany(), exportOptions{Exact: true})
	customers := readCSV(t, filepath.Join(dir, "customers.csv"))
	expect(t, cells(t, customers, "Address 1"), "12 rue Exemple\nBureau 3", "=HYPERLINK(1)")
}

func TestOriginalNamesCanBeKept(t *testing.T) {
	dir, _ := exportDemo(t, demoCompany(), exportOptions{OriginalNames: true})
	customers := readCSV(t, filepath.Join(dir, "customers.csv"))
	expect(t, cells(t, customers, "CUSTNMBR"), "DEMO001", "DEMO002")
}

func TestTheDictionarySaysWhereEachColumnComesFrom(t *testing.T) {
	dir, _ := exportDemo(t, demoCompany(), exportOptions{})
	dictionary := readCSV(t, filepath.Join(dir, "data-dictionary.csv"))
	found := map[string][]string{}
	for _, row := range dictionary[1:] {
		// The first row is the column itself; what is worked out from it comes after.
		if key := row[2] + "." + row[3]; found[key] == nil {
			found[key] = row
		}
	}
	want := map[string]string{
		"RM00101.CUSTNMBR": "customers.csv|Customer Number|RM00101|CUSTNMBR|char||Microsoft",
		"RM00101.KPDSTHST": "customers.csv|KPDSTHST|RM00101|KPDSTHST|tinyint||Not confirmed, GP name kept",
		"RM00101.CRCRDNUM": "|(left out)|RM00101|CRCRDNUM|char||",
	}
	for key, row := range want {
		if got := strings.Join(found[key], "|"); got != row {
			t.Errorf("%s: got %q, want %q", key, got, row)
		}
	}
	if got := found["SOP30200.SOPTYPE"][5]; !strings.Contains(got, "3 = Invoice") {
		t.Errorf("SOP type codes missing from the dictionary: %q", got)
	}
}

func TestTablesTheCompanyDoesNotHaveAreReportedNotFatal(t *testing.T) {
	_, results := exportDemo(t, demoCompany(), exportOptions{})
	status := map[string]string{}
	for _, result := range results {
		status[result.Table.Name] = result.Status
	}
	if status["RM00101"] != statusDone || status["PM00200"] != statusMissing {
		t.Errorf("unexpected statuses: %v", status)
	}
}

func TestALostConnectionLeavesNoHalfFile(t *testing.T) {
	gp := demoCompany()
	table := gp.tables["GL20000"]
	table.failAt = 3
	gp.tables["GL20000"] = table
	dir, results := exportDemo(t, gp, exportOptions{})
	for _, result := range results {
		if result.Table.Name == "GL20000" && result.Status != statusFailed {
			t.Errorf("status %q, want %q", result.Status, statusFailed)
		}
	}
	files, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	for _, file := range files {
		if strings.HasPrefix(file.Name(), "ledger-open") || strings.HasSuffix(file.Name(), ".tmp") {
			t.Errorf("%s was left behind", file.Name())
		}
	}
	// The other tables still come out.
	readCSV(t, filepath.Join(dir, "sales-documents-history.csv"))
}

func TestACountThatDiffersIsPointedOut(t *testing.T) {
	gp := demoCompany()
	table := gp.tables["GL20000"]
	table.counted = 5
	gp.tables["GL20000"] = table
	dir, results := exportDemo(t, gp, exportOptions{})
	for _, result := range results {
		if result.Table.Name == "GL20000" && result.Status != statusCount {
			t.Errorf("status %q, want %q", result.Status, statusCount)
		}
	}
	summary := readCSV(t, filepath.Join(dir, "export-summary.csv"))
	if !strings.Contains(strings.Join(cells(t, summary, "Status"), "|"), statusCount) {
		t.Error("the summary doesn't mention the difference")
	}
}

func TestExistingFilesAreNeverReplaced(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "notes.txt"), []byte("mine"), 0o600); err != nil {
		t.Fatal(err)
	}
	_, err := exportCompany(t.Context(), demoCompany().open(t), exportOptions{Dir: dir})
	if err == nil || !strings.Contains(err.Error(), "not empty") {
		t.Errorf("got %v, want a refusal", err)
	}
}

func TestOnlyReadsAreSent(t *testing.T) {
	gp := demoCompany()
	exportDemo(t, gp, exportOptions{Only: []string{"customers", "RM00103"}})
	write := regexp.MustCompile(`(?i)\b(insert|update|delete|merge|drop|alter|create|exec|truncate|into)\b|;`)
	for _, query := range gp.queries {
		if !strings.HasPrefix(query, "SELECT ") || write.MatchString(query) {
			t.Errorf("not a plain read: %s", query)
		}
	}
}

func TestChoosingTables(t *testing.T) {
	names := func(only ...string) string {
		tables, err := chooseTables(only)
		if err != nil {
			return err.Error()
		}
		var found []string
		for _, table := range tables {
			found = append(found, table.Name+"="+table.File)
		}
		return strings.Join(found, " ")
	}
	for want, only := range map[string][]string{
		"RM00101=customers PM00200=vendors":                                 {"customers", "pm00200"},
		"GL00100=accounts GL20000=ledger-open-years GL30000=ledger-history": {"ledger"},
		"RM00103=rm00103": {"RM00103"},
	} {
		if got := names(only...); got != want {
			t.Errorf("%q: got %q, want %q", only, got, want)
		}
	}
	if got := names("RM00101]; DROP TABLE x"); !strings.Contains(got, "unknown table") {
		t.Errorf("a hostile name got %q", got)
	}
}

func TestSamplesAreWhatTheToolWrites(t *testing.T) {
	dir, _ := exportDemo(t, demoCompany(), exportOptions{Only: []string{"customers", "ledger-open-years"}})
	for _, name := range []string{"customers.csv", "ledger-open-years.csv", "data-dictionary.csv", "export-summary.csv"} {
		got, err := os.ReadFile(filepath.Join(dir, name))
		if err != nil {
			t.Fatal(err)
		}
		sample := filepath.Join("samples", name)
		if *update {
			if err := os.WriteFile(sample, got, 0o644); err != nil {
				t.Fatal(err)
			}
			continue
		}
		want, err := os.ReadFile(sample)
		if err != nil {
			t.Fatal(err)
		}
		// Git may change line ends on Windows.
		plain := func(b []byte) string { return strings.ReplaceAll(string(b), "\r\n", "\n") }
		if plain(got) != plain(want) {
			t.Errorf("%s differs from samples/; run go test -update and read the change", name)
		}
	}
}

func TestTheNamesInDataAreUsable(t *testing.T) {
	files := map[string]bool{}
	for _, known := range knownTables {
		if !tableNumber.MatchString(known.Name) || known.Description == "" || files[known.File] {
			t.Errorf("bad table %+v", known)
		}
		files[known.File] = true
		if known.File == strings.ToLower(known.Area) {
			t.Errorf("%s is both a file and an area", known.File)
		}
	}
	for gp, name := range columnNames {
		if name.Name == "" || name.Name != strings.TrimSpace(name.Name) || (name.Source != "Microsoft" && name.Source != "SJN") {
			t.Errorf("bad column %s: %+v", gp, name)
		}
	}
	for key, meanings := range codes {
		if table, _, _ := strings.Cut(key, "."); !tableNumber.MatchString(table) || len(meanings) < 2 {
			t.Errorf("bad codes for %s", key)
		}
	}
}

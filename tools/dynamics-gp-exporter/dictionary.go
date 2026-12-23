package main

import (
	"embed"
	"encoding/csv"
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

// The names GP hides behind codes such as RM00101 and CUSTNMBR. README.md says where they come from.
//
//go:embed data/*.csv
var dataFiles embed.FS

// table is one GP table and the file it is written to.
type table struct {
	Name, File, Description, Area string
}

// columnName is the readable name of a GP column. Source is "Microsoft" when the name is the one in
// Microsoft's own GP migration code, "SJN" when it is ours.
type columnName struct {
	Name, Source string
}

type code struct {
	Number  int64
	Meaning string
}

var (
	knownTables = loadTables()
	columnNames = loadColumns()
	codes       = loadCodes() // by "TABLE.COLUMN"
)

// Never exported: passwords and payment card details. Nobody should carry these to a new system.
var secretColumns = map[string]bool{
	"CHBKPSWD": true, "ADPVAPWD": true, "CRCRDNUM": true, "CCRDXPDT": true,
}

// Left out unless -include-sensitive is given: they can identify a person or a bank account.
var sensitiveColumns = map[string]bool{
	"TXIDNMBR": true, "BRTHDATE": true, "GOVCRPID": true, "GOVINDID": true, "BNKACTNM": true, "DDACTNUM": true,
	"TXRGNNUM": true, "TAXEXMT1": true, "TAXEXMT2": true,
}

// GP's own row numbering, of no use outside GP.
var internalColumns = map[string]bool{"DEX_ROW_ID": true, "DEX_ROW_TS": true}

// readData returns the rows of an embedded file, without its header.
func readData(name string) [][]string {
	file, err := dataFiles.Open("data/" + name)
	if err != nil {
		panic(err) // embedded at build time: only a broken build gets here
	}
	defer func() { _ = file.Close() }()
	rows, err := csv.NewReader(file).ReadAll()
	if err != nil {
		panic(err)
	}
	return rows[1:]
}

func loadTables() []table {
	var tables []table
	for _, row := range readData("tables.csv") {
		tables = append(tables, table{Name: row[0], File: row[1], Description: row[2], Area: row[3]})
	}
	return tables
}

func loadColumns() map[string]columnName {
	names := map[string]columnName{}
	for _, row := range readData("columns.csv") {
		names[row[0]] = columnName{Name: row[1], Source: row[2]}
	}
	return names
}

func loadCodes() map[string][]code {
	all := map[string][]code{}
	for _, row := range readData("codes.csv") {
		number, err := strconv.ParseInt(row[2], 10, 64)
		if err != nil {
			panic(err)
		}
		key := row[0] + "." + row[1]
		all[key] = append(all[key], code{Number: number, Meaning: row[3]})
	}
	return all
}

// GP table names: two or three letters, then digits. This is also what keeps a name safe inside a query.
var tableNumber = regexp.MustCompile(`^[A-Z]{2,4}[0-9]{5,6}$`)

// chooseTables turns what follows -tables into tables: a file name (customers), an area (ledger) or any
// GP table number, known or not (RM00103). Nothing chosen means every known table.
func chooseTables(chosen []string) ([]table, error) {
	if len(chosen) == 0 {
		return knownTables, nil
	}
	var tables []table
	taken := map[string]bool{}
	add := func(t table) {
		if !taken[t.Name] {
			taken[t.Name] = true
			tables = append(tables, t)
		}
	}
	for _, name := range chosen {
		name = strings.TrimSpace(name)
		matched := false
		for _, t := range knownTables {
			if strings.EqualFold(name, t.Name) || strings.EqualFold(name, t.File) || strings.EqualFold(name, t.Area) {
				add(t)
				matched = true
			}
		}
		if matched {
			continue
		}
		number := strings.ToUpper(name)
		if !tableNumber.MatchString(number) {
			return nil, fmt.Errorf("unknown table %q: use a name from the list below or a GP table number such as RM00103", name)
		}
		add(table{Name: number, File: strings.ToLower(number)})
	}
	return tables, nil
}

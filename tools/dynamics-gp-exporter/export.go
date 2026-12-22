package main

import (
	"bufio"
	"context"
	"database/sql"
	"encoding/csv"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

// What happened to a table. These words go in export-summary.csv.
const (
	statusDone    = "Exported"
	statusEmpty   = "Empty, no file"
	statusMissing = "Not in this company"
	statusCount   = "Exported, but the number of rows changed during the export: run it again"
	statusFailed  = "Failed"
)

type exportOptions struct {
	Dir           string
	Only          []string // tables or areas; none means all
	Sensitive     bool     // include tax and bank account numbers
	Exact         bool     // write text as it is, for an import rather than a spreadsheet
	OriginalNames bool
	Report        func(tableResult) // called after each table; may be nil
}

type tableResult struct {
	Table         table
	Status        string
	Counted, Rows int64
	LeftOut       []string // columns that were not exported, by their GP name
	Err           error
	dictionary    [][]string
}

// output is one column of a file. Most come straight from a GP column; an account number or the meaning
// of a code is worked out from the value of the column before it.
type output struct {
	header string
	from   int                    // position in the query
	derive func(value any) string // nil for the value itself
}

type exporter struct {
	db       *sql.DB
	options  exportOptions
	accounts map[int64]string
}

// exportCompany writes one file per table, a data dictionary and a summary. A table that fails doesn't
// stop the others; the error returned is for problems that concern the whole export.
func exportCompany(ctx context.Context, db *sql.DB, options exportOptions) ([]tableResult, error) {
	tables, err := chooseTables(options.Only)
	if err != nil {
		return nil, err
	}
	if err := prepareFolder(options.Dir); err != nil {
		return nil, err
	}
	e := exporter{db: db, options: options}
	if err := e.loadAccounts(ctx); err != nil {
		return nil, err
	}
	var results []tableResult
	found := false
	for _, t := range tables {
		result := e.exportTable(ctx, t)
		if ctx.Err() != nil {
			return results, errors.New("stopped before the end: the files written so far are complete, the others are missing")
		}
		found = found || result.Status != statusMissing
		results = append(results, result)
		if options.Report != nil {
			options.Report(result)
		}
	}
	if !found {
		return results, errors.New("no Dynamics GP tables found in this database: check the company with -list-companies")
	}
	return results, e.writeReports(results)
}

// prepareFolder makes the folder, and refuses one that already holds files rather than mix two exports.
func prepareFolder(dir string) error {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	if len(entries) > 0 {
		return fmt.Errorf("the folder %s is not empty: choose a new one with -out", dir)
	}
	return nil
}

func (e *exporter) loadAccounts(ctx context.Context) error {
	columns, err := readColumns(ctx, e.db, "GL00105")
	if err != nil || len(columns) == 0 {
		return err
	}
	e.accounts, err = readAccounts(ctx, e.db)
	return err
}

func (e *exporter) exportTable(ctx context.Context, t table) tableResult {
	result := tableResult{Table: t, Status: statusFailed}
	columns, err := readColumns(ctx, e.db, t.Name)
	if err != nil {
		result.Err = err
		return result
	}
	if len(columns) == 0 {
		result.Status = statusMissing
		return result
	}
	kept := e.keepColumns(columns, &result)
	outputs := e.plan(t, kept, &result)
	if result.Counted, result.Err = countRows(ctx, e.db, t.Name); result.Err != nil {
		return result
	}
	if result.Counted == 0 {
		result.Status = statusEmpty
		return result
	}
	result.Err = e.writeTable(ctx, t, kept, outputs, &result)
	switch {
	case result.Err != nil:
	case result.Rows != result.Counted:
		result.Status = statusCount
	default:
		result.Status = statusDone
	}
	return result
}

// keepColumns drops GP's own columns and the ones that shouldn't leave, and records the latter.
func (e *exporter) keepColumns(columns []column, result *tableResult) []column {
	var kept []column
	for _, c := range columns {
		name := strings.ToUpper(c.Name)
		switch {
		case internalColumns[name]:
		case secretColumns[name], sensitiveColumns[name] && !e.options.Sensitive:
			result.LeftOut = append(result.LeftOut, c.Name)
			result.dictionary = append(result.dictionary,
				[]string{"", "(left out)", result.Table.Name, c.Name, c.Type, "", ""})
		default:
			kept = append(kept, c)
		}
	}
	return kept
}

// plan decides the columns of the file, and describes each one for the data dictionary.
func (e *exporter) plan(t table, columns []column, result *tableResult) []output {
	var outputs []output
	used := map[string]bool{}
	file := t.File + ".csv"
	add := func(from int, header, meaning, source string, derive func(any) string) {
		c := columns[from]
		if used[strings.ToLower(header)] {
			header += " (" + c.Name + ")"
		}
		used[strings.ToLower(header)] = true
		outputs = append(outputs, output{header: header, from: from, derive: derive})
		result.dictionary = append(result.dictionary, []string{file, header, t.Name, c.Name, c.Type, meaning, source})
	}
	for i, c := range columns {
		known, confirmed := columnNames[strings.ToUpper(c.Name)]
		header, source := known.Name, known.Source
		if !confirmed {
			header, source = c.Name, "Not confirmed, GP name kept"
		}
		if e.options.OriginalNames {
			header = c.Name
		}
		meanings := codes[t.Name+"."+strings.ToUpper(c.Name)]
		add(i, header, describeCodes(meanings), source, nil)
		if meanings != nil {
			add(i, header+" (meaning)", "The code in words", "", explainCode(meanings))
		}
		if strings.EqualFold(c.Name, "ACTINDX") && e.accounts != nil {
			add(i, "Account Number", "Looked up in GL00105", "", e.accountNumber)
		}
	}
	return outputs
}

func describeCodes(meanings []code) string {
	parts := make([]string, len(meanings))
	for i, c := range meanings {
		parts[i] = fmt.Sprintf("%d = %s", c.Number, c.Meaning)
	}
	return strings.Join(parts, ", ")
}

func explainCode(meanings []code) func(any) string {
	return func(value any) string {
		for _, c := range meanings {
			if c.Number == value {
				return c.Meaning
			}
		}
		return ""
	}
}

func (e *exporter) accountNumber(value any) string {
	index, _ := value.(int64)
	return e.accounts[index]
}

// writeTable copies the rows as they arrive, so a large table never has to fit in memory.
func (e *exporter) writeTable(ctx context.Context, t table, columns []column, outputs []output, result *tableResult) error {
	headers := make([]string, len(outputs))
	for i, o := range outputs {
		headers[i] = o.header
	}
	return e.writeFile(t.File+".csv", func(w *csv.Writer) error {
		if err := w.Write(headers); err != nil {
			return err
		}
		record := make([]string, len(outputs))
		return readRows(ctx, e.db, selectQuery(t.Name, columns), len(columns), func(row []any) error {
			for i, o := range outputs {
				record[i] = e.cell(row[o.from], columns[o.from].Type, o.derive)
			}
			result.Rows++
			return w.Write(record)
		})
	})
}

func (e *exporter) cell(value any, kind string, derive func(any) string) string {
	var text string
	if derive != nil {
		text = derive(value)
	} else {
		text = formatValue(value, kind)
	}
	if e.options.Exact {
		return text
	}
	return safeCell(text)
}

// writeFile writes to a temporary file and gives it its name only once it is complete.
func (e *exporter) writeFile(name string, write func(*csv.Writer) error) (err error) {
	path := filepath.Join(e.options.Dir, name)
	file, err := os.OpenFile(path+".tmp", os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	defer func() {
		if err != nil {
			_ = file.Close()
			_ = os.Remove(path + ".tmp")
		}
	}()
	buffer := bufio.NewWriter(file)
	// The byte-order mark makes Excel read the accents.
	if _, err := buffer.WriteString("\ufeff"); err != nil {
		return err
	}
	w := csv.NewWriter(buffer)
	w.UseCRLF = true
	if err := write(w); err != nil {
		return err
	}
	w.Flush()
	if err := errors.Join(w.Error(), buffer.Flush(), file.Close()); err != nil {
		return err
	}
	return os.Rename(path+".tmp", path)
}

// writeReports writes the data dictionary and the summary, last because they describe the rest.
func (e *exporter) writeReports(results []tableResult) error {
	dictionary := [][]string{{"File", "Column", "GP table", "GP column", "SQL type", "Codes", "Name from"}}
	summary := [][]string{{"File", "What it holds", "GP table", "Rows in GP", "Rows written", "Status", "Columns left out"}}
	for _, r := range results {
		file := ""
		if r.Status == statusDone || r.Status == statusCount {
			file = r.Table.File + ".csv"
			dictionary = append(dictionary, r.dictionary...)
		}
		status := r.Status
		if r.Err != nil {
			status += ": " + r.Err.Error()
		}
		summary = append(summary, []string{file, r.Table.Description, r.Table.Name,
			strconv.FormatInt(r.Counted, 10), strconv.FormatInt(r.Rows, 10), status, strings.Join(r.LeftOut, " ")})
	}
	for name, rows := range map[string][][]string{"data-dictionary.csv": dictionary, "export-summary.csv": summary} {
		if err := e.writeFile(name, func(w *csv.Writer) error { return w.WriteAll(rows) }); err != nil {
			return err
		}
	}
	return nil
}

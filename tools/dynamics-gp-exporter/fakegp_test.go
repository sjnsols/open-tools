package main

import (
	"context"
	"database/sql"
	"database/sql/driver"
	"errors"
	"fmt"
	"io"
	"regexp"
	"slices"
	"strings"
	"testing"
)

// A made-up GP company held in memory. It answers the few queries the exporter sends, with the same Go
// types go-mssqldb returns (bytes for numeric, int64 for tinyint, spaces padding char columns). It is not
// SQL Server: it can't tell whether SQL Server would accept a query.
type fakeGP struct {
	tables  map[string]fakeTable
	queries []string // every query received, to prove that nothing but reads is sent
}

type fakeTable struct {
	columns []column
	rows    [][]driver.Value
	counted int64 // what COUNT returns, when it must differ from the rows
	failAt  int   // fail when this row is read (1 is the first), to play a lost connection
}

func (f *fakeGP) open(t *testing.T) *sql.DB {
	t.Helper()
	db := sql.OpenDB(fakeConnector{f})
	t.Cleanup(func() { _ = db.Close() })
	return db
}

type fakeConnector struct{ gp *fakeGP }

func (c fakeConnector) Connect(context.Context) (driver.Conn, error) { return fakeConn(c), nil }
func (c fakeConnector) Driver() driver.Driver                        { return nil }

type fakeConn struct{ gp *fakeGP }

func (fakeConn) Prepare(string) (driver.Stmt, error) { return nil, errors.New("not used") }
func (fakeConn) Close() error                        { return nil }
func (fakeConn) Begin() (driver.Tx, error)           { return nil, errors.New("not used") }

var fromTable = regexp.MustCompile(`FROM \[dbo\]\.\[(\w+)\]`)

func (c fakeConn) QueryContext(_ context.Context, query string, args []driver.NamedValue) (driver.Rows, error) {
	c.gp.queries = append(c.gp.queries, query)
	if strings.Contains(query, "INFORMATION_SCHEMA.COLUMNS") {
		rows := &fakeRows{names: []string{"COLUMN_NAME", "DATA_TYPE"}}
		for _, col := range c.gp.tables[args[0].Value.(string)].columns {
			rows.values = append(rows.values, []driver.Value{col.Name, col.Type})
		}
		return rows, nil
	}
	match := fromTable.FindStringSubmatch(query)
	if match == nil {
		return nil, fmt.Errorf("unexpected query: %s", query)
	}
	table, ok := c.gp.tables[match[1]]
	if !ok {
		return nil, fmt.Errorf("invalid object name '%s'", match[1])
	}
	if strings.Contains(query, "COUNT_BIG(*)") {
		counted := table.counted
		if counted == 0 {
			counted = int64(len(table.rows))
		}
		return &fakeRows{names: []string{""}, values: [][]driver.Value{{counted}}}, nil
	}
	selected := regexp.MustCompile(`\[(\w+)\]`).FindAllStringSubmatch(strings.Split(query, " FROM ")[0], -1)
	rows := &fakeRows{failAt: table.failAt}
	for _, name := range selected {
		rows.names = append(rows.names, name[1])
	}
	for _, row := range table.rows {
		values := make([]driver.Value, len(rows.names))
		for i, name := range rows.names {
			values[i] = row[slices.IndexFunc(table.columns, func(c column) bool { return c.Name == name })]
		}
		rows.values = append(rows.values, values)
	}
	return rows, nil
}

type fakeRows struct {
	names  []string
	values [][]driver.Value
	next   int
	failAt int
}

func (r *fakeRows) Columns() []string { return r.names }
func (r *fakeRows) Close() error      { return nil }
func (r *fakeRows) Next(dest []driver.Value) error {
	if r.next >= len(r.values) {
		return io.EOF
	}
	r.next++
	if r.next == r.failAt {
		return errors.New("connection reset")
	}
	copy(dest, r.values[r.next-1])
	return nil
}

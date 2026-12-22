package main

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/url"
	"runtime"
	"strings"

	_ "github.com/microsoft/go-mssqldb" // the SQL Server driver
)

// systemDatabase holds the list of companies. GP 2013 and later can rename it; -system-database says so.
const systemDatabase = "DYNAMICS"

// connection is where to connect and as whom. Without a user, Windows signs in as the person running the tool.
type connection struct {
	Server, Database, User, Password string
	Trust                            bool // accept the server's own certificate
}

// address builds the driver's connection URL. Every part is escaped, so a password can hold any character.
func (c connection) address() string {
	host, instance, _ := strings.Cut(c.Server, `\`)
	query := url.Values{
		"database":          {c.Database},
		"app name":          {"dynamics-gp-exporter"},
		"ApplicationIntent": {"ReadOnly"},
		"encrypt":           {"true"},
	}
	if c.Trust {
		query.Set("TrustServerCertificate", "true")
	}
	address := url.URL{
		Scheme:   "sqlserver",
		Host:     strings.Replace(host, ",", ":", 1), // SQL Server tools write a port as "host,1433"
		RawQuery: query.Encode(),
	}
	if instance != "" {
		address.Path = "/" + instance
	}
	if c.User != "" {
		address.User = url.UserPassword(c.User, c.Password)
	}
	return address.String()
}

// openServer connects to a real SQL Server.
func openServer(c connection) (*sql.DB, error) {
	if c.User == "" && runtime.GOOS != "windows" {
		return nil, errors.New("signing in with your Windows account works only on Windows: add -user")
	}
	return sql.Open("sqlserver", c.address())
}

// column is a column as SQL Server describes it.
type column struct {
	Name, Type string
}

// readColumns lists the columns a table really has: they differ between GP versions. None means no such table.
func readColumns(ctx context.Context, db *sql.DB, tableName string) ([]column, error) {
	rows, err := db.QueryContext(ctx, `SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS`+
		` WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = @p1 ORDER BY ORDINAL_POSITION`, tableName)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var columns []column
	for rows.Next() {
		var c column
		if err := rows.Scan(&c.Name, &c.Type); err != nil {
			return nil, err
		}
		columns = append(columns, c)
	}
	return columns, rows.Err()
}

func countRows(ctx context.Context, db *sql.DB, tableName string) (int64, error) {
	var count int64
	err := db.QueryRowContext(ctx, "SELECT COUNT_BIG(*) FROM "+quoted("dbo")+"."+quoted(tableName)).Scan(&count)
	return count, err
}

// selectQuery reads the given columns of a table.
func selectQuery(tableName string, columns []column) string {
	names := make([]string, len(columns))
	for i, c := range columns {
		names[i] = quoted(c.Name)
	}
	return "SELECT " + strings.Join(names, ", ") + " FROM " + quoted("dbo") + "." + quoted(tableName)
}

// quoted makes a name safe inside a query.
func quoted(name string) string {
	return "[" + strings.ReplaceAll(name, "]", "]]") + "]"
}

// readRows calls use with each row of a query. The slice is reused from one row to the next.
func readRows(ctx context.Context, db *sql.DB, query string, width int, use func([]any) error) error {
	rows, err := db.QueryContext(ctx, query)
	if err != nil {
		return err
	}
	defer func() { _ = rows.Close() }()
	values := make([]any, width)
	targets := make([]any, width)
	for i := range values {
		targets[i] = &values[i]
	}
	for rows.Next() {
		if err := rows.Scan(targets...); err != nil {
			return err
		}
		if err := use(values); err != nil {
			return err
		}
	}
	return rows.Err()
}

// readAccounts returns the account number behind each account index, for the tables that only hold the index.
func readAccounts(ctx context.Context, db *sql.DB) (map[int64]string, error) {
	accounts := map[int64]string{}
	columns := []column{{"ACTINDX", "int"}, {"ACTNUMST", "char"}}
	err := readRows(ctx, db, selectQuery("GL00105", columns), len(columns), func(row []any) error {
		index, ok := row[0].(int64)
		if !ok {
			return fmt.Errorf("unexpected account index %v", row[0])
		}
		accounts[index] = formatValue(row[1], columns[1].Type)
		return nil
	})
	return accounts, err
}

type company struct {
	ID, Name string
}

func listCompanies(ctx context.Context, db *sql.DB) ([]company, error) {
	var companies []company
	columns := []column{{"INTERID", "char"}, {"CMPNYNAM", "char"}}
	err := readRows(ctx, db, selectQuery("SY01500", columns), len(columns), func(row []any) error {
		companies = append(companies, company{ID: formatValue(row[0], "char"), Name: formatValue(row[1], "char")})
		return nil
	})
	return companies, err
}

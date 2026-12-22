// Dynamics GP exporter: copies the tables of a Dynamics GP company into CSV files a person can read.
// It only ever sends SELECT queries, and talks to no other machine than the SQL Server it is given.
package main

import (
	"context"
	"database/sql"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"os/signal"
	"strings"
	"time"
)

// version is set when a release is built.
var version = "dev"

// The password is read from here, never from the command line, where other programs can see it.
const passwordVariable = "GP_SQL_PASSWORD"

const (
	exitOK = iota
	exitFailed
	exitUsage
)

const usage = `Dynamics GP exporter %s
Copies the tables of a Dynamics GP company into readable CSV files, with a data dictionary.
It reads only: nothing in GP is changed.

  1. List the companies:
     dynamics-gp-exporter -server GPSERVER\GP -list-companies
  2. Export one, by its database name:
     dynamics-gp-exporter -server GPSERVER\GP -company TWO

Options:
`

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	code := run(ctx, os.Args[1:], os.Getenv, os.Stdout, openServer)
	stop()
	os.Exit(code)
}

type settings struct {
	connection connection
	export     exportOptions
	list       bool
	system     string
	tables     string
}

// parse reads the command line. ok is false when the help was shown instead.
func parse(args []string, getenv func(string) string, out io.Writer) (s settings, ok bool) {
	flags := flag.NewFlagSet("dynamics-gp-exporter", flag.ContinueOnError)
	flags.SetOutput(out)
	flags.StringVar(&s.connection.Server, "server", "", `SQL Server of GP: HOST, HOST\INSTANCE or HOST,PORT`)
	flags.StringVar(&s.connection.Database, "company", "", "database name of the company to export")
	flags.BoolVar(&s.list, "list-companies", false, "list the companies on this server and stop")
	flags.StringVar(&s.export.Dir, "out", "", "new folder for the files (default gp-COMPANY-DATE)")
	flags.StringVar(&s.tables, "tables", "", "only these, separated by commas: names or areas from the list below, or GP table numbers")
	flags.StringVar(&s.connection.User, "user", "", "SQL Server user (default: your Windows account). Put the password in the variable "+passwordVariable)
	flags.BoolVar(&s.connection.Trust, "trust-certificate", false, "accept the server's own certificate, on a network you trust")
	flags.BoolVar(&s.export.Sensitive, "include-sensitive", false, "include tax and bank account numbers (passwords and card numbers never are)")
	flags.BoolVar(&s.export.Exact, "exact", false, "keep text that looks like a formula as it is, for an import; don't open these files in Excel")
	flags.BoolVar(&s.export.OriginalNames, "original-names", false, "name the columns as GP does (CUSTNMBR)")
	flags.StringVar(&s.system, "system-database", systemDatabase, "GP system database, for -list-companies")
	flags.Usage = func() { printHelp(flags, out) }
	if err := flags.Parse(args); err != nil {
		return s, false
	}
	problem := ""
	switch {
	case len(args) == 0:
		flags.Usage()
		return s, false
	case flags.NArg() > 0:
		problem = fmt.Sprintf("unexpected %q", flags.Arg(0))
	case s.connection.Server == "":
		problem = "-server is missing"
	case s.connection.Database == "" && !s.list:
		problem = "-company is missing; -list-companies shows the names"
	}
	if s.connection.User != "" {
		s.connection.Password = getenv(passwordVariable)
		if s.connection.Password == "" && problem == "" {
			problem = "-user needs its password in the environment variable " + passwordVariable
		}
	}
	if problem != "" {
		_, _ = fmt.Fprintln(out, problem)
		return s, false
	}
	if s.list {
		s.connection.Database = s.system
	}
	if s.export.Dir == "" {
		s.export.Dir = fmt.Sprintf("gp-%s-%s", s.connection.Database, time.Now().Format(time.DateOnly))
	}
	if s.tables != "" {
		s.export.Only = strings.Split(s.tables, ",")
	}
	return s, true
}

func printHelp(flags *flag.FlagSet, out io.Writer) {
	_, _ = fmt.Fprintf(out, usage, version)
	flags.PrintDefaults()
	_, _ = fmt.Fprintln(out, "\nTables, by area:")
	area := ""
	for _, t := range knownTables {
		if t.Area != area {
			area = t.Area
			_, _ = fmt.Fprintf(out, "  %s\n", strings.ToLower(area))
		}
		_, _ = fmt.Fprintf(out, "    %-31s %-9s %s\n", t.File, t.Name, t.Description)
	}
}

// run is the whole program. open is how it reaches a server, so the tests can give it a made-up one.
func run(ctx context.Context, args []string, getenv func(string) string, out io.Writer, open func(connection) (*sql.DB, error)) int {
	s, ok := parse(args, getenv, out)
	if !ok {
		return exitUsage
	}
	if err := execute(ctx, s, out, open); err != nil {
		_, _ = fmt.Fprintln(out, "\nError:", err)
		if strings.Contains(err.Error(), "certificate") {
			_, _ = fmt.Fprintln(out, "GP servers often use a certificate of their own. If you trust this network, add -trust-certificate.")
		}
		return exitFailed
	}
	return exitOK
}

func execute(ctx context.Context, s settings, out io.Writer, open func(connection) (*sql.DB, error)) error {
	db, err := open(s.connection)
	if err != nil {
		return err
	}
	defer func() { _ = db.Close() }()
	if s.list {
		return printCompanies(ctx, db, out)
	}
	failed := 0
	s.export.Report = func(r tableResult) {
		if r.Status == statusFailed {
			failed++
		}
		printResult(out, r)
	}
	if _, err := exportCompany(ctx, db, s.export); err != nil {
		return err
	}
	_, _ = fmt.Fprintf(out, "\nThe files are in %s. Start with export-summary.csv, then data-dictionary.csv.\n", s.export.Dir)
	if failed > 0 {
		return errors.New("some tables could not be exported; the summary says which")
	}
	return nil
}

func printCompanies(ctx context.Context, db *sql.DB, out io.Writer) error {
	companies, err := listCompanies(ctx, db)
	if err != nil {
		return err
	}
	for _, c := range companies {
		_, _ = fmt.Fprintf(out, "%-10s %s\n", c.ID, c.Name)
	}
	return nil
}

func printResult(out io.Writer, r tableResult) {
	switch r.Status {
	case statusMissing:
		return
	case statusEmpty:
		_, _ = fmt.Fprintf(out, "%-36s empty\n", r.Table.File)
	case statusFailed:
		_, _ = fmt.Fprintf(out, "%-36s FAILED: %v\n", r.Table.File, r.Err)
	default:
		_, _ = fmt.Fprintf(out, "%-36s %d rows\n", r.Table.File+".csv", r.Rows)
		if r.Status == statusCount {
			_, _ = fmt.Fprintf(out, "%-36s GP had %d rows when the export started: run it again when nobody is posting\n", "", r.Counted)
		}
	}
}

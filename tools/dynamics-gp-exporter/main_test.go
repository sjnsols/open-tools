package main

import (
	"bytes"
	"context"
	"database/sql"
	"database/sql/driver"
	"errors"
	"path/filepath"
	"strings"
	"testing"

	"github.com/microsoft/go-mssqldb/msdsn"
)

// runWith runs the command line against a made-up server and returns its exit code and output.
func runWith(t *testing.T, gp *fakeGP, args ...string) (int, string, connection) {
	t.Helper()
	var output bytes.Buffer
	var used connection
	code := run(t.Context(), args, func(string) string { return "" }, &output, func(c connection) (*sql.DB, error) {
		used = c
		return gp.open(t), nil
	})
	return code, output.String(), used
}

func TestNoArgumentsExplainsTheTool(t *testing.T) {
	code, output, _ := runWith(t, demoCompany())
	if code != 2 || !strings.Contains(output, "-list-companies") || !strings.Contains(output, "reads only") {
		t.Errorf("code %d, output %q", code, output)
	}
}

func TestExportFromTheCommandLine(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "export")
	code, output, used := runWith(t, demoCompany(), "-server", `GPSERVER\GP`, "-company", "TWO", "-out", dir, "-tables", "customers,ledger")
	if code != 0 || !strings.Contains(output, "customers.csv") || !strings.Contains(output, "2 rows") {
		t.Errorf("code %d, output %q", code, output)
	}
	if used.Database != "TWO" {
		t.Errorf("opened %q", used.Database)
	}
}

func TestAFailedTableGivesAnErrorCode(t *testing.T) {
	gp := demoCompany()
	table := gp.tables["RM00101"]
	table.failAt = 1
	gp.tables["RM00101"] = table
	code, output, _ := runWith(t, gp, "-server", "S", "-company", "TWO", "-out", filepath.Join(t.TempDir(), "x"), "-tables", "customers")
	if code != 1 || !strings.Contains(output, "connection reset") {
		t.Errorf("code %d, output %q", code, output)
	}
}

func TestAWrongCompanyIsCaught(t *testing.T) {
	code, output, _ := runWith(t, &fakeGP{tables: map[string]fakeTable{}}, "-server", "S", "-company", "MASTER", "-out", filepath.Join(t.TempDir(), "x"))
	if code != 1 || !strings.Contains(output, "no Dynamics GP tables") {
		t.Errorf("code %d, output %q", code, output)
	}
}

func TestListCompanies(t *testing.T) {
	gp := &fakeGP{tables: map[string]fakeTable{"SY01500": {
		columns: []column{{"INTERID", "char"}, {"CMPNYNAM", "char"}},
		rows:    [][]driver.Value{{"TWO  ", "Fabrikam, Inc.   "}},
	}}}
	code, output, used := runWith(t, gp, "-server", "S", "-list-companies")
	if code != 0 || !strings.Contains(output, "TWO") || !strings.Contains(output, "Fabrikam, Inc.") {
		t.Errorf("code %d, output %q", code, output)
	}
	if used.Database != "DYNAMICS" {
		t.Errorf("opened %q", used.Database)
	}
}

func TestThePasswordComesFromTheEnvironmentAndIsNeverPrinted(t *testing.T) {
	var output bytes.Buffer
	var used connection
	env := func(name string) string { return map[string]string{passwordVariable: "s3cret;x"}[name] }
	code := run(t.Context(), []string{"-server", "S", "-company", "TWO", "-user", "reader"}, env, &output, func(c connection) (*sql.DB, error) {
		used = c
		return nil, errors.New("login failed")
	})
	if code != 1 || used.Password != "s3cret;x" || strings.Contains(output.String(), "s3cret") {
		t.Errorf("code %d, output %q", code, output.String())
	}
	code = run(t.Context(), []string{"-server", "S", "-company", "TWO", "-user", "reader"}, func(string) string { return "" }, &output, nil)
	if code != 2 || !strings.Contains(output.String(), passwordVariable) {
		t.Errorf("a missing password: code %d, output %q", code, output.String())
	}
}

func TestConnectionAddress(t *testing.T) {
	address := connection{Server: `GPSERVER\GP`, Database: "TWO", User: "re@der", Password: "p:/?#"}.address()
	for _, want := range []string{"sqlserver://re%40der:p%3A%2F%3F%23@GPSERVER/GP", "database=TWO", "ApplicationIntent=ReadOnly"} {
		if !strings.Contains(address, want) {
			t.Errorf("%q not in %q", want, address)
		}
	}
	// The driver itself must understand it.
	parsed, err := msdsn.Parse(connection{Server: `GPSERVER\GP`, Database: "TWO", User: "re@der", Password: "p:/?#", Trust: true}.address())
	if err != nil {
		t.Fatal(err)
	}
	if parsed.Host != "GPSERVER" || parsed.Instance != "GP" || parsed.Database != "TWO" || parsed.User != "re@der" ||
		parsed.Password != "p:/?#" || !parsed.ReadOnlyIntent || parsed.Encryption != msdsn.EncryptionRequired || !parsed.TLSConfig.InsecureSkipVerify {
		t.Errorf("the driver read %+v", parsed)
	}
	for server, want := range map[string]string{"host,1444": "@host:1444?", "host:1444": "@host:1444?", "host": "@host?"} {
		if got := (connection{Server: server, User: "u"}).address(); !strings.Contains(got, want) {
			t.Errorf("%s: %q not in %q", server, want, got)
		}
	}
	if got := (connection{Server: "h", Trust: true}).address(); !strings.Contains(got, "TrustServerCertificate=true") {
		t.Errorf("trust not in %q", got)
	}
}

func TestStoppingLeavesNothingHalfDone(t *testing.T) {
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if _, err := exportCompany(ctx, demoCompany().open(t), exportOptions{Dir: filepath.Join(t.TempDir(), "x")}); err == nil {
		t.Error("an interrupted export must say so")
	}
}

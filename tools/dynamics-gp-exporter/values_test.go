package main

import (
	"testing"
	"time"
)

func TestFormatValue(t *testing.T) {
	for _, test := range []struct {
		name  string
		value any
		kind  string
		want  string
	}{
		{"padded text", "ACME   ", "char", "ACME"},
		{"text from bytes", []byte("Québec  "), "varchar", "Québec"},
		{"zero bytes", "A\x00B", "char", "AB"},
		{"number", []byte("1234.50000"), "numeric", "1234.5"},
		{"large number", []byte("12345678901234.12345"), "numeric", "12345678901234.12345"},
		{"no digit before the point", []byte(".25000"), "numeric", "0.25"},
		{"negative zero", []byte("-.00000"), "numeric", "0"},
		{"whole number ending in zeros", []byte("100"), "numeric", "100"},
		{"integer", int64(-12), "int", "-12"},
		{"date", day(2026, 12, 22), "datetime", "2026-12-22"},
		{"empty date", day(1900, 1, 1), "datetime", ""},
		{"time of day", time.Date(1900, 1, 1, 14, 5, 9, 0, time.UTC), "datetime", "14:05:09"},
		{"date and time", time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC), "datetime", "2026-01-02 03:04:05"},
		{"bytes", []byte{0, 255}, "binary", "0x00ff"},
		{"nothing", nil, "char", ""},
	} {
		if got := formatValue(test.value, test.kind); got != test.want {
			t.Errorf("%s: got %q, want %q", test.name, got, test.want)
		}
	}
}

func TestSafeCell(t *testing.T) {
	for value, want := range map[string]string{
		"=1+1": "'=1+1", "+1 514": "'+1 514", "@x": "'@x", "-Cash-": "'-Cash-", "\tx": "'\tx",
		"-12.5": "-12.5", "ACME": "ACME", "": "",
	} {
		if got := safeCell(value); got != want {
			t.Errorf("%q: got %q, want %q", value, got, want)
		}
	}
}

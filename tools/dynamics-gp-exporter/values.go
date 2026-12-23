package main

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// formatValue writes a value the way any program can read it: no padding, dates as 2026-12-22, numbers
// with a point and no trailing zeros. kind is the SQL Server type of the column.
func formatValue(value any, kind string) string {
	switch v := value.(type) {
	case nil:
		return ""
	case string:
		return cleanText(v)
	case int64:
		return strconv.FormatInt(v, 10)
	case time.Time:
		return formatTime(v)
	case []byte:
		switch kind {
		case "numeric", "decimal", "money", "smallmoney":
			return formatNumber(string(v))
		case "binary", "varbinary", "timestamp":
			return fmt.Sprintf("0x%x", v)
		}
		return cleanText(string(v))
	}
	return fmt.Sprint(value)
}

// GP pads its text columns with spaces, and some old ones hold zero bytes.
func cleanText(text string) string {
	return strings.TrimRight(strings.ReplaceAll(text, "\x00", ""), " ")
}

// formatNumber drops the zeros of "1234.50000". It works on the text, so no digit is ever rounded.
func formatNumber(number string) string {
	if strings.Contains(number, ".") {
		number = strings.TrimRight(strings.TrimRight(number, "0"), ".")
	}
	sign := ""
	if rest, negative := strings.CutPrefix(number, "-"); negative {
		sign, number = "-", rest
	}
	if number == "" {
		return "0"
	}
	if number[0] == '.' {
		number = "0" + number
	}
	return sign + number
}

// GP has no empty dates: it stores 1900-01-01, and uses the same day to hold a time alone.
func formatTime(t time.Time) string {
	noTime := t.Hour() == 0 && t.Minute() == 0 && t.Second() == 0
	emptyDay := t.Year() == 1900 && t.YearDay() == 1
	switch {
	case emptyDay && noTime:
		return ""
	case emptyDay:
		return t.Format(time.TimeOnly)
	case noTime:
		return t.Format(time.DateOnly)
	}
	return t.Format(time.DateTime)
}

var plainNumber = regexp.MustCompile(`^-?\d+(\.\d+)?$`)

// safeCell keeps a spreadsheet from running text that looks like a formula.
func safeCell(text string) string {
	if text == "" || !strings.ContainsRune("=+-@\t\r", rune(text[0])) || plainNumber.MatchString(text) {
		return text
	}
	return "'" + text
}

# Dynamics GP exporter

Copy your Dynamics GP data into CSV files a person can read, with a data dictionary: `CUSTNMBR` in `RM00101` becomes "Customer Number" in `customers.csv`. One small program, no installation, and it only reads.

[Français plus bas](#exportateur-dynamics-gp)

Microsoft ends support for Dynamics GP on December 31, 2029, and its security updates on April 30, 2031 ([Microsoft](https://learn.microsoft.com/en-us/dynamics-gp/terms/lifecycle)). Whatever replaces it, someone has to get the data out and understand it first.

> **Not yet tried on a real GP database.** It was tried on SQL Server 2022 with a few GP tables we made up and filled with invented data (300,000 ledger lines, totals equal to the cent). Try it on a copy of your database first, compare a few totals with GP, and [tell us](https://github.com/sjnsols/open-tools/issues) what you find.

## What you get

| In GP                              | In the export                                       |
| ---------------------------------- | --------------------------------------------------- |
| Table `RM00101`                    | `customers.csv`                                     |
| `CUSTNMBR`, `CUSTNAME`, `CRLMTAMT` | Customer Number, Customer Name, Credit Limit Amount |
| `ACTINDX` = 7 in a ledger entry    | Account Index 7, and Account Number 000-1100-00     |
| `SOPTYPE` = 3                      | SOP Type 3, and its meaning: Invoice                |
| `1900-01-01`, GP's empty date      | An empty cell                                       |
| `"ACME           "`                | `ACME`                                              |

23 tables come out by default: customers, vendors, their addresses and transactions, the chart of accounts and the ledger, items and quantities, sales documents, purchase orders, payment terms and bank accounts. Any other GP table works by its number (`-tables RM00103`). See [samples/](samples/) for real output from a made-up company.

Two more files come with every export:

- **`export-summary.csv`**: each table, its rows in GP and its rows written, so a difference can't go unnoticed.
- **`data-dictionary.csv`**: each column, the GP table and column it comes from, its type, its codes, and where its name comes from.

## Run it

You need the name of the SQL Server that holds GP, and an account allowed to read it.

1. Download the file for your system from [Releases](https://github.com/sjnsols/open-tools/releases) (look for `dynamics-gp-exporter`), and check it against `SHA256SUMS.txt`.
2. Open a terminal in the folder where you saved it.
3. List the companies, then export one by the name in the first column.

**Windows** (PowerShell; signs in with your Windows account):

```powershell
Rename-Item dynamics-gp-exporter-*-windows-amd64.exe dynamics-gp-exporter.exe
.\dynamics-gp-exporter.exe -server GPSERVER\GP -list-companies
.\dynamics-gp-exporter.exe -server GPSERVER\GP -company TWO
```

The program isn't signed, so Windows may ask before it runs it the first time.

**macOS and Linux** (with a SQL Server user):

```sh
mv dynamics-gp-exporter-*-darwin-arm64 dynamics-gp-exporter   # or linux-amd64
chmod +x dynamics-gp-exporter
read -rs GP_SQL_PASSWORD && export GP_SQL_PASSWORD
./dynamics-gp-exporter -server gpserver,1433 -user reader -company TWO
```

On macOS, if the system blocks the file, run `xattr -d com.apple.quarantine dynamics-gp-exporter`.

Useful options:

- `-tables customers,vendors,ledger`: only these files or areas. Run the program alone to see the whole list.
- `-exact`: for files that go into another system rather than a spreadsheet. Without it, text that starts with `=`, `+`, `-` or `@` gets an apostrophe so that Excel can't run it.
- `-original-names`: keep `CUSTNMBR` as the column name.
- `-include-sensitive`: add tax and bank account numbers.
- `-trust-certificate`: when the server uses a certificate of its own, on a network you trust.

## What makes it different

- **Readable without a GP consultant.** The usual ways out are a paid connector, or a raw copy of tables and columns with coded names.
- **It says what it doesn't know.** 456 of its 525 column names are the ones Microsoft uses in its own GP migration code, and 69 are ours. A column in neither list keeps its GP name, and the data dictionary says so.
- **It reads only.** It sends `SELECT` queries and nothing else, and connects to no other machine than your SQL Server.
- **It protects you.** Card numbers and passwords stored in GP are never exported. Tax and bank account numbers are left out unless you ask. The summary names every column left out.

## Limits

- Notes, attachments, payroll, fixed assets, project accounting and third-party tables aren't in the default list. Payroll tables hold social insurance numbers: don't export them by number without thinking it through.
- Codes are written in words only where Microsoft's code gives their meaning: sales document types, purchase order types and statuses, customer and vendor document types.
- The export isn't frozen in time: if people work in GP while it runs, one file can be a few minutes older than another. Run it when nobody is posting, or on a restored backup.
- On a busy server, reading a large history table can slow others down.
- Phone numbers come as GP stores them, digits only: `41855501170000` is 418-555-0117 with an empty extension.
- One company at a time. The rows of a file are in no special order.

## Where the names come from

- Column names and codes: Microsoft's [GP migration for Business Central](https://github.com/microsoft/ALAppExtensions/tree/main/Apps/W1/HybridGP) (MIT license), read on 2026-12-22.
- Table numbers: the same source and [Victoria Yudin's GP table lists](https://victoriayudin.com/gp-tables/).

It depends on one library, Microsoft's [SQL Server driver for Go](https://github.com/microsoft/go-mssqldb): there is no reasonable way to talk to SQL Server without one.

## Need it adapted to your systems?

SJN Solutions moves data off old systems, connects the new ones and builds what's missing. [Book a free 30-minute call](https://calendly.com/sjnsols/30-minute-intro-call?utm_source=github&utm_medium=readme&utm_campaign=dynamics-gp-exporter) · [sjnsols.com](https://sjnsols.com/?utm_source=github&utm_medium=readme&utm_campaign=dynamics-gp-exporter)

MIT license.

---

## Exportateur Dynamics GP

Copiez vos données de Dynamics GP dans des fichiers CSV lisibles, avec un dictionnaire de données : `CUSTNMBR` de la table `RM00101` devient « Customer Number » dans `customers.csv`. Un seul petit programme, sans installation, qui ne fait que lire.

Microsoft met fin au soutien de Dynamics GP le 31 décembre 2029 et à ses mises à jour de sécurité le 30 avril 2031 ([Microsoft](https://learn.microsoft.com/en-us/dynamics-gp/terms/lifecycle)). Peu importe ce qui le remplace, il faut d'abord sortir les données et les comprendre.

> **Pas encore essayé sur une vraie base de données GP.** Il a été essayé sur SQL Server 2022 avec quelques tables GP recréées et remplies de données inventées (300 000 lignes de grand livre, totaux égaux au cent près). Essayez-le d'abord sur une copie de votre base, comparez quelques totaux avec GP et [dites-nous](https://github.com/sjnsols/open-tools/issues) ce que vous constatez.

### Ce que vous obtenez

- Par défaut, 23 tables, un fichier par table : clients, fournisseurs, leurs adresses et leurs transactions, plan comptable et grand livre, articles et quantités, documents de vente, bons de commande, modalités de paiement et comptes bancaires. Toute autre table GP s'exporte par son numéro.
- Les noms des fichiers et des colonnes sont en anglais, comme dans GP.
- Le numéro de compte à côté de l'index qui le cache, la signification des codes, des dates vides vraiment vides et du texte sans espaces de remplissage.
- `export-summary.csv` : pour chaque table, le nombre de lignes dans GP et dans le fichier.
- `data-dictionary.csv` : pour chaque colonne, la table et la colonne GP d'origine, son type, ses codes et la source de son nom.

### Comment l'utiliser

Il faut le nom du serveur SQL de GP et un compte autorisé à le lire. Téléchargez le fichier pour votre système à partir des [versions publiées](https://github.com/sjnsols/open-tools/releases) (cherchez `dynamics-gp-exporter`), puis suivez les commandes de la section anglaise pour Windows, macOS ou Linux. Sous Windows, l'outil se connecte avec votre compte Windows.

### Ce qui le distingue

- **Lisible sans consultant GP**, là où les solutions habituelles sont un connecteur payant ou une copie brute de tables aux noms codés.
- **Il dit ce qu'il ne sait pas.** 456 de ses 525 noms de colonnes viennent du code de migration de Microsoft, et 69 sont les nôtres. Une colonne absente des deux listes garde son nom GP.
- **Il ne fait que lire** et ne se connecte à aucune autre machine que votre serveur SQL.
- **Il vous protège.** Les numéros de carte et les mots de passe enregistrés dans GP ne sont jamais exportés. Les numéros fiscaux et bancaires ne le sont que si vous le demandez.

### Limites

- Les notes, les pièces jointes, la paie, les immobilisations et les tables d'autres fournisseurs ne font pas partie de la liste par défaut.
- L'exportation n'est pas figée dans le temps : lancez-la quand personne ne travaille dans GP, ou sur une copie restaurée.
- Une entreprise à la fois. Les lignes d'un fichier ne suivent aucun ordre particulier.

### Besoin d'une version adaptée à vos systèmes?

Solutions SJN sort les données des vieux systèmes, relie les nouveaux et construit ce qui manque. [Réservez un appel gratuit de 30 minutes](https://calendly.com/sjnsols/30-minute-intro-call?utm_source=github&utm_medium=readme&utm_campaign=dynamics-gp-exporter) · [sjnsols.com](https://sjnsols.com/?utm_source=github&utm_medium=readme&utm_campaign=dynamics-gp-exporter)

Licence MIT.

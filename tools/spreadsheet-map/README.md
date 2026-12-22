# Spreadsheet map

The customer list is in four files, under three names, and no two agree. This script finds that out for you: point it at a folder of Excel and CSV files, and it draws which lists are kept in several places, which files are copies, and which workbooks read another one.

[Français plus bas](#carte-des-tableurs)

## What it does

It compares what the columns hold, not only their names. `Customer`, `Bill to` and `Nom du client` are the same list if the same customers are in them.

You get one web page, to read or to send to a colleague:

- **The lists kept in more than one file**: the files, the column in each, and how many of the values each one has.
- **Copies**: files or tabs that hold the same rows, or nearly.
- **Workbooks that read another one**, and whether that other file is still in the folder.
- **Files it couldn't read**, with the reason.

The page shows file names, tab names and column names. It doesn't show the values.

## Run it

You need [Python](https://www.python.org/downloads/) 3.12 or later, and nothing else. Download [`spreadsheet_map.py`](https://raw.githubusercontent.com/sjnsols/open-tools/main/tools/spreadsheet-map/spreadsheet_map.py).

1. Open a terminal in the folder where you saved it.
2. Give it the folder to look in. Folders inside it are included:
   - **Windows:** `py spreadsheet_map.py "C:\Users\you\Documents\Office"`
   - **macOS and Linux:** `python3 spreadsheet_map.py ~/Documents/Office`
3. Open `spreadsheet-map.html` in your browser.

To try it first, use the made-up folder in [samples/office/](samples/office/). The result is [samples/map.html](samples/map.html).

```text
> py spreadsheet_map.py samples/office
Reading the files...
6 spreadsheets · 1 group of copies
2 lists are kept in more than one file.
Open spreadsheet-map.html
```

Options:

- `--lang fr`: the page and the messages in French.
- `--out page.html`: where to write the page.
- `--force`: replace an earlier page.

## What makes it different

- **It looks at a whole folder**, not at two files you already suspect.
- **It finds lists by their content**, so a different column name, accents, capitals or the order of the rows don't hide them.
- **Nothing leaves your computer.** Your files are only read. No account, no library to install: one file you can read before you run it.

## How it decides

- **Same list:** at least 5 different values in common, and at least half of the shorter column is in the other one. Names, codes, phones and numbers of 4 digits or more count. Dates, amounts and quantities don't.
- **Copies:** at least 5 rows, and 80% of the rows of the shorter table are in the other one. Smaller tables must be identical.

## Limits

- It finds lists that look the same; you decide whether they should be one. A column of cities or of employees can show up too.
- "Acme Inc." and "Acme" are two different values.
- If a table has no column names, its first row can be taken for them, and shown on the page. Look at the page before you send it.
- It reads .xlsx, .xlsm, .csv and .tsv. Older .xls files and files with a password are listed as not read. Google Sheets must be downloaded first.
- Up to 100 MB per file, and the first 200,000 rows of a tab. Allow about a minute per million rows.
- With files online only (OneDrive, Google Drive), reading them downloads them.

## Need one list instead of four?

SJN Solutions connects tools so they talk to each other. [Book a free 30-minute call](https://calendly.com/sjnsols/30-minute-intro-call?utm_source=github&utm_medium=readme&utm_campaign=spreadsheet-map) · [sjnsols.com](https://sjnsols.com/?utm_source=github&utm_medium=readme&utm_campaign=spreadsheet-map)

MIT license.

---

## Carte des tableurs

La liste des clients se trouve dans quatre fichiers, sous trois noms, et aucun ne concorde. Ce script vous le montre : donnez-lui un dossier de fichiers Excel et CSV, et il dessine quelles listes sont à plusieurs endroits, quels fichiers sont des copies et quels classeurs en lisent un autre.

### Ce que fait le script

Il compare le contenu des colonnes, pas seulement leur nom. `Customer`, `Bill to` et `Nom du client` sont la même liste si les mêmes clients s'y trouvent.

Vous obtenez une page Web, à lire ou à envoyer à un collègue : les listes présentes dans plus d'un fichier, les copies, les liens entre classeurs et les fichiers non lus, avec la raison. La page montre les noms des fichiers, des onglets et des colonnes, pas les valeurs.

### Comment l'utiliser

Il faut [Python](https://www.python.org/downloads/) 3.12 ou plus récent, et rien d'autre. Téléchargez [`spreadsheet_map.py`](https://raw.githubusercontent.com/sjnsols/open-tools/main/tools/spreadsheet-map/spreadsheet_map.py), ouvrez un terminal dans le même dossier, puis donnez-lui le dossier à examiner :

- **Windows :** `py spreadsheet_map.py "C:\Users\vous\Documents\Bureau" --lang fr`
- **macOS et Linux :** `python3 spreadsheet_map.py ~/Documents/Bureau --lang fr`

Ouvrez ensuite `carte-des-tableurs.html` dans votre navigateur. `--out` choisit où écrire la page et `--force` remplace une page existante. Vos fichiers sont seulement lus, et rien ne quitte votre ordinateur.

### Comment il décide

- **Même liste :** au moins 5 valeurs différentes en commun, et au moins la moitié de la colonne la plus courte se trouve dans l'autre. Les noms, codes, téléphones et numéros de 4 chiffres ou plus comptent; les dates, montants et quantités, non.
- **Copies :** au moins 5 lignes, dont 80 % de celles du tableau le plus court se trouvent dans l'autre. Les tableaux plus petits doivent être identiques.

### Limites

- Le script trouve des listes semblables; c'est à vous de décider si elles devraient n'en faire qu'une. Une colonne de villes ou d'employés peut aussi apparaître.
- « Acme inc. » et « Acme » sont deux valeurs différentes.
- Si un tableau n'a pas de noms de colonnes, sa première ligne peut être prise pour des noms et affichée. Regardez la page avant de l'envoyer.
- Il lit les fichiers .xlsx, .xlsm, .csv et .tsv. Les anciens .xls et les fichiers avec mot de passe sont indiqués comme non lus. Il faut d'abord télécharger les fichiers Google Sheets.
- Jusqu'à 100 Mo par fichier et 200 000 lignes par onglet. Comptez environ une minute par million de lignes.
- Lire des fichiers gardés en ligne seulement (OneDrive, Google Drive) les télécharge.

### Besoin d'une seule liste au lieu de quatre?

Solutions SJN relie vos outils pour qu'ils se parlent. [Réservez un appel gratuit de 30 minutes](https://calendly.com/sjnsols/30-minute-intro-call?utm_source=github&utm_medium=readme&utm_campaign=spreadsheet-map) · [sjnsols.com](https://sjnsols.com/?utm_source=github&utm_medium=readme&utm_campaign=spreadsheet-map)

Licence MIT.

# Contact list fixer

Give it a Canadian contact list in Excel or CSV and get it back clean: postal codes, phones, provinces, Québec city names and accents written one way, business numbers checked, possible duplicates pointed out.

[Français plus bas](#nettoyeur-de-liste-de-contacts)

**Open it:** https://labs.sjnsols.com/contact-list-fixer/

## What it does

1. You add a list of customers, contacts or suppliers, as Excel (.xlsx) or CSV, or paste the cells. The page recognizes the columns by their names, in English or French, or by what they hold. You can change any guess.
2. It fixes what it can be sure of and lists every change, before and after.
3. You download the list, with the same rows and columns, plus two columns at the end: what to check, and possible duplicates.

| Column             | What is fixed                                                                                    | What is pointed out                                          |
| ------------------ | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| Postal code        | `h2x1y4` to `H2X 1Y4`; the letters O, I and L typed for a digit                                  | Incomplete codes; a code from another province               |
| Phone              | Four formats to choose from; "poste 22", "x22" and "ext 22" are kept                             | Missing area code, impossible numbers, two numbers in a cell |
| Province           | English and French names and old short forms (Qué., P.Q., C.-B., Alta.) to a code or a full name | Anything that isn't a province or territory                  |
| City               | The official name of the 1,200 or so municipalities of Québec: `st-jerome` to `Saint-Jérôme`     |                                                              |
| Email              | Capitals, `mailto:`, brackets                                                                    | Incomplete addresses, two in a cell                          |
| NEQ                | Spaces                                                                                           | Not 10 digits, or not starting with 11, 22, 33 or 88         |
| GST/HST number     | `123456782rt0001` to `123456782 RT0001`                                                          | Wrong length, a wrong check digit, an account other than RT  |
| QST number         | `1234567890tq0001` to `1234567890 TQ0001`                                                        | Wrong length                                                 |
| Every other column | Extra spaces, and accents broken by a bad import (`MontrÃ©al` to `Montréal`)                     | Accents already lost (`Montr�al`)                            |

Rows are pointed out as possible duplicates when they share an email, a NEQ, a GST or QST number, or a name with a phone or a postal code. "Les Entreprises Démo inc." and "Entreprises Demo" count as the same name. Two people at the same company don't count as duplicates.

## What makes it different

- **It knows Canadian data.** General cleaners don't know that P.Q. is Québec, that H is Montréal, or what a NEQ looks like.
- **It doesn't guess.** A doubtful cell stays as it is and is named in the "To check" column. "NE" could be Nebraska or Nouvelle-Écosse, so the page asks.
- **Your list never leaves your computer.** The browser reads it; nothing is uploaded, and there is no account.
- **Safe to open in Excel.** Cells that could run as a formula are neutralized in the downloads.

## How to run it

Nothing to install on Windows, macOS or Linux: open https://labs.sjnsols.com/contact-list-fixer/ in a recent version of Chrome, Edge, Firefox or Safari.

To run your own copy, download this repository and serve the `site` folder:

- **Windows:** install Python from python.org, then in the repository folder run `py -m http.server 8080 --directory site`
- **macOS and Linux:** in the repository folder, run `python3 -m http.server 8080 --directory site`

Then open http://localhost:8080/contact-list-fixer/.

## Limits

- It checks how a value is written, not that it exists: a well-formed postal code, phone or business number can still be wrong. The page links to the GST/HST registry and to Revenu Québec's validation.
- For the QST number and the NEQ, only the length and the first digits are checked: no official description of a check digit was found.
- Capitals in names aren't changed: "TREMBLAY" stays "TREMBLAY", because "MacDonald" and "de la Fontaine" can't be guessed.
- City names are corrected only for municipalities of Québec, in rows with Québec as the province or a Québec postal code. Boroughs, former cities and other provinces are left alone.
- Rows with a country other than Canada or a US ZIP code keep their postal code and state as they are.
- A phone from another country starts with +, which a spreadsheet can read as a formula, so the download puts an apostrophe in front of it.
- The result is a CSV file, even when the list was an Excel file: colours, formulas and other sheets don't come along. Blank rows are dropped.
- Older Excel files (.xls) and files with a password can't be read: save them as .xlsx first. Up to 25 MB and 200,000 rows.

## Sources

- Postal code structure and the province of each first letter: Canada Post, [Postal codes](https://www.canadapost-postescanada.ca/cpc/en/support/articles/addressing-guidelines/postal-codes.page). The letters never used: [Wikipedia](https://en.wikipedia.org/wiki/Postal_codes_in_Canada).
- NEQ: Québec, [Description of the information file](https://www.quebec.ca/entreprises-et-travailleurs-autonomes/obtenir-renseignements-entreprise/recherche-registre-entreprises/description-elements-information).
- GST/HST account numbers: Canada Revenue Agency, [Program accounts](https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/business-registration/business-number-program-account/need-program-accounts.html). The check digit follows [python-stdnum](https://arthurdejong.org/python-stdnum/); no official description was found.
- QST numbers: Revenu Québec, SW-340-V guide.
- City names: [Répertoire des municipalités du Québec](https://www.donneesquebec.ca/recherche/dataset/repertoire-des-municipalites-du-quebec), CC-BY 4.0, read on 2026-12-22.

## Need it adapted to your systems?

SJN Solutions connects your tools so they talk to each other, and cleans data where it starts. [Book a free 30-minute call](https://calendly.com/sjnsols/30-minute-intro-call?utm_source=github&utm_medium=readme&utm_campaign=contact-list-fixer) · [sjnsols.com](https://sjnsols.com/?utm_source=github&utm_medium=readme&utm_campaign=contact-list-fixer)

MIT license.

---

## Nettoyeur de liste de contacts

Donnez-lui une liste de contacts canadienne en Excel ou en CSV et récupérez-la propre : codes postaux, téléphones, provinces, villes du Québec et accents écrits d'une seule façon, numéros d'entreprise vérifiés, doublons possibles signalés.

**Ouvrir l'outil :** https://labs.sjnsols.com/contact-list-fixer/

### Ce que fait l'outil

1. Vous ajoutez une liste de clients, de contacts ou de fournisseurs, en Excel (.xlsx) ou en CSV, ou vous collez les cellules. La page reconnaît les colonnes par leur nom, en français ou en anglais, ou par leur contenu. Vous pouvez corriger chaque choix.
2. Elle corrige ce dont elle peut être sûre et liste chaque changement, avant et après.
3. Vous téléchargez la liste, avec les mêmes lignes et les mêmes colonnes, plus deux colonnes à la fin : quoi vérifier et les doublons possibles.

Sont corrigés : les codes postaux (`h2x1y4` devient `H2X 1Y4`), les téléphones (quatre formats au choix, numéros de poste conservés), les provinces (noms français et anglais, anciennes abréviations comme P.Q. ou C.-B.), le nom officiel des quelque 1 200 municipalités du Québec, les courriels, l'écriture des numéros de TPS, de TVQ et du NEQ, les espaces en trop et les accents brisés par une mauvaise importation (`MontrÃ©al`).

Sont signalés sans être modifiés : les codes postaux incomplets ou d'une autre province, les numéros impossibles, les courriels incomplets, les numéros d'entreprise mal formés et les accents déjà perdus. Les lignes qui partagent un courriel, un numéro d'entreprise, ou un nom avec un téléphone ou un code postal sont présentées comme doublons possibles.

### Ce qui le distingue

- **Il connaît les données canadiennes.** Les nettoyeurs généraux ne savent pas que P.Q. veut dire Québec, que H correspond à Montréal, ni à quoi ressemble un NEQ.
- **Il ne devine pas.** Une cellule douteuse reste telle quelle et figure dans la colonne « À vérifier ».
- **Votre liste ne quitte jamais votre ordinateur.** Le navigateur la lit; rien n'est téléversé et aucun compte n'est nécessaire.
- **Sans risque dans Excel.** Les cellules qui pourraient s'exécuter comme une formule sont neutralisées dans les téléchargements.

### Comment l'utiliser

Rien à installer sous Windows, macOS ou Linux : ouvrez https://labs.sjnsols.com/contact-list-fixer/ dans une version récente de Chrome, Edge, Firefox ou Safari. Pour utiliser votre propre copie, suivez les commandes de la section anglaise.

### Limites

- L'outil vérifie la forme d'une valeur, pas qu'elle existe : un code postal, un téléphone ou un numéro bien formé peut quand même être faux.
- Pour le numéro de TVQ et le NEQ, seuls la longueur et les premiers chiffres sont vérifiés : aucune description officielle d'un chiffre de contrôle n'a été trouvée.
- Les majuscules des noms ne changent pas : « TREMBLAY » reste « TREMBLAY ».
- Les villes sont corrigées seulement pour les municipalités du Québec, dans les lignes dont la province est le Québec ou dont le code postal est québécois. Les arrondissements et les anciennes villes restent tels quels.
- Les lignes d'un autre pays gardent leur code postal et leur État. Un téléphone qui commence par + reçoit une apostrophe dans le fichier téléchargé, car un tableur pourrait y voir une formule.
- Le résultat est un fichier CSV, même si la liste était un fichier Excel. Les lignes vides sont retirées.
- Les anciens fichiers .xls et ceux avec mot de passe doivent d'abord être enregistrés en .xlsx. Jusqu'à 25 Mo et 200 000 lignes.

### Besoin d'une version adaptée à vos systèmes?

Solutions SJN relie vos outils pour qu'ils se parlent et règle les données à la source. [Réservez un appel gratuit de 30 minutes](https://calendly.com/sjnsols/30-minute-intro-call?utm_source=github&utm_medium=readme&utm_campaign=contact-list-fixer) · [sjnsols.com](https://sjnsols.com/?utm_source=github&utm_medium=readme&utm_campaign=contact-list-fixer)

Licence MIT.

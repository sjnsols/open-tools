# Customer list checker

Compare the customers in your job app or CRM with the ones in your accounting: who is missing, whose details differ, and who is there twice.

[Français plus bas](#vérificateur-de-listes-de-clients)

**Open it:** https://labs.sjnsols.com/customer-list-checker/

## What it does

1. You add two customer lists, as Excel (.xlsx) or CSV. You can also paste the cells.
2. The page pairs the customers of the two lists, even when a name is written differently.
3. You see whose email, phone or postal code differs, the pairs to check, who is in one list only and who is in a list twice, and download it all as a CSV. Nothing is changed in your systems.

What each list needs:

| Must have                    | Helpful                               |
| ---------------------------- | ------------------------------------- |
| The customer or company name | Email, phone, address, contact person |

## What makes it different

- **It knows Québec business names:** "Les Entreprises Démo inc." and "ENTREPRISES DEMO LTÉE" are one customer. Accents, capitals, articles and Inc., ltée or s.e.n.c. don't count, and "Exemple, Marie" is "Marie Exemple".
- **It compares the details, not only the names:** email, phone and postal code.
- **It doesn't guess in silence.** Names that are only close, or another name with the same email or phone, are shown apart as "maybe the same customer".
- **Your files never leave your computer.** The browser reads them; nothing is uploaded, and there is no account.

## How to run it

Nothing to install on Windows, macOS or Linux: open https://labs.sjnsols.com/customer-list-checker/ in a recent version of Chrome, Edge, Firefox or Safari.

To run your own copy, for example on a computer with no internet access, download this repository and serve the `site` folder (browsers don't load the page's modules from a file opened directly):

- **Windows:** install Python from python.org, then in the repository folder run `py -m http.server 8080 --directory site`
- **macOS:** in Terminal, in the repository folder, run `python3 -m http.server 8080 --directory site`
- **Linux:** in the repository folder, run `python3 -m http.server 8080 --directory site`

Then open http://localhost:8080/customer-list-checker/.

## Limits

- Not tested with a real export from each app. The columns are found by their names, in English or French; if a list isn't read, name the column "Customer".
- A name can be paired by its words, its email or its phone. A typing error in the first three letters of every word, with no shared email or phone, is missed: both then show as "in one list only".
- Two different businesses can have the same name. Check before you merge anything.
- Two addresses are compared by their postal code only, not by their street.
- An email or phone on more than 5 customers of a list isn't used to pair them.
- Older Excel files (.xls) must be saved as .xlsx first. Up to 25 MB and 200,000 rows per file.

## Need it adapted to your systems?

SJN Solutions connects your tools so they talk to each other and automates the work you do by hand. [Book a free 30-minute call](https://calendly.com/sjnsols/30-minute-intro-call?utm_source=github&utm_medium=readme&utm_campaign=customer-list-checker) · [sjnsols.com](https://sjnsols.com/?utm_source=github&utm_medium=readme&utm_campaign=customer-list-checker)

MIT license.

---

## Vérificateur de listes de clients

Comparez les clients de votre application ou CRM avec ceux de votre comptabilité : qui manque, qui a des renseignements différents et qui est en double.

**Ouvrir l'outil :** https://labs.sjnsols.com/customer-list-checker/

### Ce que fait l'outil

1. Vous ajoutez deux listes de clients, en Excel (.xlsx) ou en CSV. Vous pouvez aussi coller les cellules.
2. La page jumelle les clients des deux listes, même quand un nom est écrit autrement.
3. Vous voyez les courriels, téléphones et codes postaux qui diffèrent, les paires à vérifier, les clients présents dans une seule liste et ceux qui sont en double, et téléchargez le tout en CSV. Rien n'est modifié dans vos systèmes.

Ce que chaque liste doit contenir :

| Obligatoire                         | Utile                                            |
| ----------------------------------- | ------------------------------------------------ |
| Le nom du client ou de l'entreprise | Courriel, téléphone, adresse, personne-ressource |

### Ce qui le distingue

- **Il connaît les noms d'entreprises du Québec :** « Les Entreprises Démo inc. » et « ENTREPRISES DEMO LTÉE » sont un seul client. Les accents, les majuscules, les articles et inc., ltée ou s.e.n.c. ne comptent pas, et « Exemple, Marie » est « Marie Exemple ».
- **Il compare les renseignements, pas seulement les noms :** courriel, téléphone et code postal.
- **Il ne devine pas en silence.** Les noms qui se ressemblent seulement, ou un autre nom avec le même courriel ou téléphone, sont montrés à part : « peut-être le même client ».
- **Vos fichiers ne quittent jamais votre ordinateur.** Le navigateur les lit; rien n'est téléversé et aucun compte n'est nécessaire.

### Comment l'utiliser

Rien à installer sous Windows, macOS ou Linux : ouvrez https://labs.sjnsols.com/customer-list-checker/ dans une version récente de Chrome, Edge, Firefox ou Safari.

Pour utiliser votre propre copie, par exemple sur un ordinateur sans accès à Internet, téléchargez ce dépôt et lancez un petit serveur web sur le dossier `site` (les navigateurs ne chargent pas les modules de la page à partir d'un fichier ouvert directement) :

- **Windows :** installez Python à partir de python.org, puis, dans le dossier du dépôt, lancez `py -m http.server 8080 --directory site`
- **macOS :** dans le Terminal, dans le dossier du dépôt, lancez `python3 -m http.server 8080 --directory site`
- **Linux :** dans le dossier du dépôt, lancez `python3 -m http.server 8080 --directory site`

Ouvrez ensuite http://localhost:8080/customer-list-checker/.

### Limites

- L'outil n'a pas été testé avec une vraie exportation de chaque application. Les colonnes sont trouvées par leur nom, en français ou en anglais; si une liste n'est pas lue, nommez la colonne « Client ».
- Un nom est jumelé par ses mots, son courriel ou son téléphone. Une faute de frappe dans les trois premières lettres de chaque mot, sans courriel ni téléphone en commun, n'est pas repérée : les deux clients sont alors « dans une seule liste ».
- Deux entreprises différentes peuvent avoir le même nom. Vérifiez avant de fusionner quoi que ce soit.
- Deux adresses sont comparées par leur code postal seulement, pas par la rue.
- Un courriel ou un téléphone présent chez plus de 5 clients d'une liste ne sert pas à les jumeler.
- Les anciens fichiers Excel (.xls) doivent d'abord être enregistrés en .xlsx. Jusqu'à 25 Mo et 200 000 lignes par fichier.

### Besoin d'une version adaptée à vos systèmes?

Solutions SJN relie vos outils pour qu'ils se parlent et automatise le travail fait à la main. [Réservez un appel gratuit de 30 minutes](https://calendly.com/sjnsols/30-minute-intro-call?utm_source=github&utm_medium=readme&utm_campaign=customer-list-checker) · [sjnsols.com](https://sjnsols.com/?utm_source=github&utm_medium=readme&utm_campaign=customer-list-checker)

Licence MIT.

# E-transfer payment matcher

Give it your bank transactions and your unpaid invoices, and see which invoices each Interac e-Transfer paid.

[Français plus bas](#virements-interac-et-factures)

**Open it:** https://labs.sjnsols.com/etransfer-matcher/

## What it does

1. You add two files, as CSV or Excel (.xlsx): the transactions of your bank account, and your unpaid invoices (an accounts receivable aging **detail** report, or any list with one row per invoice). You can also paste the cells.
2. The page finds the Interac e-Transfers you received and reads the sender's name, and the message when the bank gives it.
3. For each transfer, you get the invoice or invoices it pays, in three groups:
   - **Ready to record:** the customer or the invoice number is right, and the amount is exact to the cent.
   - **To check first:** a likely invoice with one doubt, and the reason: a part payment, another name, two choices of invoices that give the same amount.
   - **No invoice:** nothing fits.
4. The list downloads as CSV, one row per invoice paid. Nothing is recorded anywhere: you enter the payments in your accounting software.

What each file needs:

| File              | Must have                                           | Helpful                            |
| ----------------- | --------------------------------------------------- | ---------------------------------- |
| Bank transactions | Date, description, amount (or a debit and a credit) | The message sent with the transfer |
| Unpaid invoices   | Invoice number, customer, amount still owed         | Invoice date                       |

## What makes it different

- **One transfer for several invoices.** It looks for the invoices of that customer that add up to the transfer, not only for equal amounts.
- **It reads Interac descriptions in English and French,** such as "INTERAC e-Transfer From", "e-Transfer - Autodeposit" and "Virement Interac de".
- **Names the way they are written in Québec.** "LES ENTREPRISES DEMO" is "Entreprises Démo ltée"; accents, legal forms, numbered companies and names cut short by the bank are handled.
- **Bank files without column names.** The first line of a Desjardins, TD or CIBC file is already a transaction, and it is read as one.
- **It says when it isn't sure,** and why.
- **Your files never leave your computer.** The browser reads them; nothing is uploaded, and there is no account.

## How to run it

Nothing to install on Windows, macOS or Linux: open https://labs.sjnsols.com/etransfer-matcher/ in a recent version of Chrome, Edge, Firefox or Safari.

To run your own copy, for example on a computer with no internet access, download this repository and serve the `site` folder (browsers don't load the page's modules from a file opened directly):

- **Windows:** install Python from python.org, then in the repository folder run `py -m http.server 8080 --directory site`
- **macOS:** in Terminal, in the repository folder, run `python3 -m http.server 8080 --directory site`
- **Linux:** in the repository folder, run `python3 -m http.server 8080 --directory site`

Then open http://localhost:8080/etransfer-matcher/.

## Limits

- The bank layouts come from public descriptions and open-source readers of those files, not from the banks. They were tested with made-up files, not with a real file from each bank. If yours isn't recognized, add column names (Date, Description, Amount) and try again.
- Some banks write no name on the line (TD writes a short code). Those transfers are matched only when a single unpaid invoice has exactly that amount, and always as "to check".
- National Bank and Laurentian Bank: no public description of their CSV files was found. Any file with column names works.
- PDF statements can't be read. Older Excel files (.xls) and files with a password must be saved as .xlsx first.
- A transfer is compared with the invoices of one customer. One transfer that pays the invoices of two customers is not found, unless the message names them.
- With many unpaid invoices for one customer (more than about 15), the search for a combination can stop before the end. The result is then marked "to check".
- When a date such as 03/04/2026 can be read two ways, the page says how it read it. Dates don't change which invoices match, only which come first when there is a choice, and whether one dated after the transfer goes to "to check".
- Up to 25 MB and 200,000 rows per file.

## Need it adapted to your systems?

SJN Solutions connects your tools so they talk to each other and automates the checks you do by hand. [Book a free 30-minute call](https://calendly.com/sjnsols/30-minute-intro-call?utm_source=github&utm_medium=readme&utm_campaign=etransfer-matcher) · [sjnsols.com](https://sjnsols.com/?utm_source=github&utm_medium=readme&utm_campaign=etransfer-matcher)

MIT license. Interac e-Transfer is a trademark of Interac Corp.; this tool is not affiliated with Interac or any bank.

---

## Virements Interac et factures

Donnez-lui vos transactions bancaires et vos factures impayées, et voyez quelles factures chaque virement Interac a payées.

**Ouvrir l'outil :** https://labs.sjnsols.com/etransfer-matcher/

### Ce que fait l'outil

1. Vous ajoutez deux fichiers, en CSV ou en Excel (.xlsx) : les transactions de votre compte bancaire et vos factures impayées (un rapport **détaillé** des comptes clients, ou toute liste avec une ligne par facture). Vous pouvez aussi coller les cellules.
2. La page trouve les virements Interac reçus et lit le nom de l'expéditeur, ainsi que le message quand la banque le fournit.
3. Pour chaque virement, vous obtenez la ou les factures payées, en trois groupes :
   - **Prêts à inscrire :** le client ou le numéro de facture correspond, et le montant est exact au cent près.
   - **À vérifier d'abord :** une facture probable avec un doute, et la raison : un paiement partiel, un autre nom, deux choix de factures qui donnent le même montant.
   - **Sans facture :** rien ne correspond.
4. La liste se télécharge en CSV, une ligne par facture payée. Rien n'est inscrit nulle part : vous entrez les paiements dans votre logiciel comptable.

Ce que chaque fichier doit contenir :

| Fichier                | Obligatoire                                           | Utile                              |
| ---------------------- | ----------------------------------------------------- | ---------------------------------- |
| Transactions bancaires | Date, description, montant (ou un débit et un crédit) | Le message envoyé avec le virement |
| Factures impayées      | Numéro de facture, client, montant encore dû          | Date de facture                    |

### Ce qui le distingue

- **Un virement pour plusieurs factures.** L'outil cherche les factures de ce client qui totalisent le virement, pas seulement les montants égaux.
- **Il lit les descriptions Interac en français et en anglais,** comme « Virement Interac de », « INTERAC e-Transfer From » et « e-Transfer - Autodeposit ».
- **Les noms tels qu'on les écrit au Québec.** « LES ENTREPRISES DEMO » est « Entreprises Démo ltée »; les accents, les formes juridiques, les sociétés à numéro et les noms coupés par la banque sont pris en charge.
- **Les fichiers bancaires sans noms de colonnes.** La première ligne d'un fichier de Desjardins, de TD ou de CIBC est déjà une transaction, et elle est lue comme telle.
- **Il dit quand il n'est pas certain,** et pourquoi.
- **Vos fichiers ne quittent jamais votre ordinateur.** Le navigateur les lit; rien n'est téléversé et aucun compte n'est nécessaire.

### Comment l'utiliser

Rien à installer sous Windows, macOS ou Linux : ouvrez https://labs.sjnsols.com/etransfer-matcher/ dans une version récente de Chrome, Edge, Firefox ou Safari.

Pour utiliser votre propre copie, par exemple sur un ordinateur sans accès à Internet, téléchargez ce dépôt et lancez un petit serveur web sur le dossier `site` (les navigateurs ne chargent pas les modules de la page à partir d'un fichier ouvert directement) :

- **Windows :** installez Python à partir de python.org, puis, dans le dossier du dépôt, lancez `py -m http.server 8080 --directory site`
- **macOS :** dans le Terminal, dans le dossier du dépôt, lancez `python3 -m http.server 8080 --directory site`
- **Linux :** dans le dossier du dépôt, lancez `python3 -m http.server 8080 --directory site`

Ouvrez ensuite http://localhost:8080/etransfer-matcher/.

### Limites

- Les formats bancaires viennent de descriptions publiques et de lecteurs libres de ces fichiers, pas des banques. Ils ont été testés avec des fichiers fictifs, pas avec un vrai fichier de chaque banque. Si le vôtre n'est pas reconnu, ajoutez des noms de colonnes (Date, Description, Montant) et réessayez.
- Certaines banques n'écrivent aucun nom sur la ligne (TD écrit un code court). Ces virements ne sont associés que si une seule facture impayée a exactement ce montant, et toujours « à vérifier ».
- Banque Nationale et Banque Laurentienne : aucune description publique de leurs fichiers CSV n'a été trouvée. Tout fichier avec des noms de colonnes convient.
- Les relevés PDF ne peuvent pas être lus. Les anciens fichiers Excel (.xls) et ceux avec mot de passe doivent d'abord être enregistrés en .xlsx.
- Un virement est comparé aux factures d'un seul client. Un virement qui paie les factures de deux clients n'est pas trouvé, sauf si le message les nomme.
- Avec beaucoup de factures impayées pour un même client (plus d'environ 15), la recherche d'une combinaison peut s'arrêter avant la fin. Le résultat est alors marqué « à vérifier ».
- Quand une date comme 03/04/2026 peut être lue de deux façons, la page indique comment elle l'a lue. Les dates ne changent pas les factures trouvées, seulement lesquelles passent en premier quand il y a un choix, et si une facture datée après le virement est « à vérifier ».
- Jusqu'à 25 Mo et 200 000 lignes par fichier.

### Besoin d'une version adaptée à vos systèmes?

Solutions SJN relie vos outils pour qu'ils se parlent et automatise les vérifications faites à la main. [Réservez un appel gratuit de 30 minutes](https://calendly.com/sjnsols/30-minute-intro-call?utm_source=github&utm_medium=readme&utm_campaign=etransfer-matcher) · [sjnsols.com](https://sjnsols.com/?utm_source=github&utm_medium=readme&utm_campaign=etransfer-matcher)

Licence MIT. Virement Interac est une marque de commerce d'Interac Corp.; cet outil n'est affilié ni à Interac ni à une banque.

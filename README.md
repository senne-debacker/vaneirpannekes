# Vaneir ne Kwis?

Een spel voor de hele familie. Liedjes en familiefoto's komen door elkaar, en iedereen legt ze op jaartal op een eigen tijdlijn. Gebaseerd op HITSENTA.

Het grote scherm (een laptop, liefst aan de tv) toont de foto of speelt het liedje. Iedereen raadt op de eigen gsm.

Er zijn drie pagina's:

- **Het spel**: `https://senne-debacker.github.io/vaneirpannekes/`
- **Foto's insturen**: `https://senne-debacker.github.io/vaneirpannekes/insturen/`. Die werkt alleen met de volledige link die de spelleider krijgt bij *Laat insturen*.
- **Screensaver**: `https://senne-debacker.github.io/vaneirpannekes/tv/`. Alleen de gebreide winteravond, voor op de tv. De knoppen verdwijnen vanzelf. In de browser waar je foto's staan, toont de knop **Foto's** ze als diavoorstelling, zonder jaartallen. De foto's worden daarbij nergens naartoe gestuurd.

## Spelen

1. **Foto's klaarzetten.** Eén persoon, de spelleider, kiest *Foto's klaarzetten* op de laptop en voegt alle foto's in één keer toe. Daarna krijgt elke foto een jaartal: typ het jaar, druk op Enter en de volgende foto verschijnt. Staat er een datum in het bestand of in de bestandsnaam, dan stelt het spel dat jaar voor. Kijk dat na, want bij scans klopt het vaak niet. Ligt een foto op haar kant? Kies *Foto's draaien* en tik erop.
2. **Kopie bewaren.** Kies onderaan *Kopie bewaren*. Dat ene bestand bevat alle foto's en jaartallen.
3. **Foto's van anderen.** Zie hieronder.
4. **Nieuw spel.** Kies *Nieuw spel* op de laptop. De anderen scannen de QR-code met hun gsm en typen hun naam.
5. **Raden.** Tik op je gsm de plek op je lijn aan en leg vast. Juist, dan blijft de kaart liggen. Wie eerst genoeg kaarten heeft, wint.

De spelleider raadt niet mee, want die kent de jaren al. In de kamer kies je hoeveel foto's en liedjes er komen, de tijd per kaart, ploegen, en welke muziek: *Onze lijst* of *Alle hits*. Kaarten uit een vorig spel komen pas terug als alle andere geweest zijn.

Is een gsm de verbinding kwijt? Scan de code opnieuw, en je eigen tijdlijn is terug. Is de laptop herladen? Kies *Verder spelen*.

## Anderen foto's laten insturen

1. Kies in het fotoboek *Laat insturen* en log in met het wachtwoord van de spelleider.
2. Je krijgt een link en een QR-code. Stuur die naar de familie.
3. Zij kiezen foto's, vullen het jaartal in en sturen ze in. Ze zien alleen hun eigen foto's.
4. Bij jou verschijnen de foto's onder *Nieuw*. Ze doen pas mee als jij ze aanvinkt.

Doe dit altijd op **dezelfde laptop en in dezelfde browser**. Daar staat de sleutel, en zonder die sleutel kan niemand de ingestuurde foto's openen, ook jij niet. De sleutel zit mee in *Kopie bewaren*. Maak dus een kopie zodra je de link hebt.

## De foto's en privacy

- De foto's staan **alleen in de browser van de laptop** van de spelleider. Ze zitten niet in deze map, niet in git en niet op de website.
- Ze horen bij dat ene adres in die ene browser. Op een ander adres, in een andere browser of op een andere laptop begin je met een leeg fotoboek. Verhuizen doe je met *Kopie bewaren* en *Kopie openen*.
- Gebruik geen privévenster: dan zijn de foto's weg zodra je het sluit.
- Een ingestuurde foto wordt op het toestel van de afzender versleuteld. Ze wacht bij Firebase (Google) tot de laptop van de spelleider ze ophaalt, en wordt daar dan gewist. Google kan ze niet bekijken.
- Elke foto wordt verkleind en opnieuw getekend. Plaats, datum en toestel gaan daarbij verloren.
- Tijdens het spel gaan de foto's versleuteld van de laptop naar de gsm's in de kamer. Lukt dat niet rechtstreeks, bijvoorbeeld omdat een gsm op 4G zit, dan lopen ze versleuteld langs een tussenserver van PeerJS.
- Een gsm krijgt alleen de foto. Het jaartal en het bijschrift komen pas mee met het antwoord.
- Wie meespeelt, ziet de foto's en kan er dus een schermafbeelding van maken. Deel de kamercode alleen met je gezelschap.
- **Zet het `.tijdlijn`-bestand nooit in deze map of in een openbare repo.** Daar zitten de familiefoto's in. Git negeert die bestanden voor de zekerheid.

Het spel gebruikt vier diensten van buitenaf: Apple voor de liedjes en hoezen, PeerJS om de toestellen met elkaar te verbinden, Google Fonts voor de letters, en Firebase voor het insturen. Er is dus internet nodig.

## Zelf draaien

Er hoeft niets geïnstalleerd te worden, behalve [Node](https://nodejs.org).

```bash
node tools/serve.mjs
```

Met gsm's op dezelfde wifi:

```bash
node tools/serve.mjs --wifi
```

Open op de laptop het adres dat verschijnt, niet `localhost`. Anders wijst de QR-code naar het verkeerde toestel.

Insturen werkt niet op een wifi-adres dat met `http://` begint, want versleutelen kan alleen op een beveiligde pagina. Online werkt het wel.

De tests:

```bash
npm test
```

## De naam veranderen

De naam staat op drie plaatsen: `NAME` in `js/config.js`, en `<title>` in `index.html` en in `insturen/index.html`. Laat `ROOMS` in `js/config.js` staan.

## Op GitHub Pages zetten

Dit is een gewone statische website zonder bouwstap, dus Pages kan de map tonen zoals ze is: *Settings*, *Pages*, *Deploy from a branch*, `main`, `/ (root)`, *Save*. Iedereen kan de code dan zien. De foto's niet, want die staan er niet in.

## De brievenbus instellen (eenmalig)

Zolang dit niet gebeurd is, blijft *Laat insturen* verborgen. De rest van het spel werkt gewoon.

1. Maak een gratis project op [console.firebase.google.com](https://console.firebase.google.com). Analytics is niet nodig.
2. Kies *Firestore Database*, *Create database*, *Standard*, locatie `eur3`, *production mode*.
3. Plak bij *Rules* de inhoud van `firestore.rules` en kies *Publish*.
4. Kies *Authentication* en zet *Email/Password* aan. Voeg bij *Users* de gebruiker `spelleider@example.com` toe met een lang wachtwoord. Dat adres hoeft niet te bestaan.
5. Voeg bij *Project settings* een webapp toe. Zet `projectId` en `apiKey` in `INBOX` in `js/config.js`.

De `apiKey` is niet geheim: hij zegt alleen welk project het is. De regels en de versleuteling beschermen de foto's. Het wachtwoord is wel geheim en hoort nergens in deze map.

## De stijl

Alles wat gebreid lijkt, wordt steek voor steek getekend in `js/knit.js`. De kerstboom die je ziet terwijl een liedje speelt, staat in `js/tree.js`: de lichtjes volgen de muziek. De motieven staan daar als kleine breipatronen, met één letter per steek. De kleuren van de wol staan in `js/palette.js`.

## Goed om te weten

- De laptop is het spel. Hou het tabblad open en vooraan, en laat de laptop niet in slaap vallen.
- *Onze lijst* zijn de liedjes met `"ours":1` in `data/songs.json`. Zet het erbij of haal het weg om de lijst te veranderen; er moeten er minstens 25 overblijven.
- De liedjes zijn fragmenten van 30 seconden. Bij een liedje telt het jaar waarin die opname uitkwam.
- Er kunnen 16 mensen meedoen.
- iPhone-foto's (HEIC) werken in elke browser. Het omzetten gebeurt op de laptop zelf en duurt ongeveer een seconde per foto.
- Foto's van voor 1950 krijgen hun eigen kleur op de lijn.

## Van anderen

- `js/vendor/heic-to.js`: [heic-to](https://github.com/hoppergee/heic-to), licentie LGPL-3.0 (zie `js/vendor/heic-to.LICENSE`).
- [PeerJS](https://peerjs.com), licentie MIT, geladen via jsDelivr.

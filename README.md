# TIJDLIJN (werktitel)

Een spel voor de hele familie. Liedjes en familiefoto's komen door elkaar, en iedereen legt ze op jaartal op een eigen tijdlijn. Gebaseerd op HITSENTA.

Het grote scherm (een laptop, liefst aan de tv) toont de foto of speelt het liedje. Iedereen raadt op de eigen gsm.

## Spelen

1. **Foto's klaarzetten.** Eén persoon, de spelleider, kiest *Foto's klaarzetten* op de laptop en voegt alle foto's in één keer toe. Daarna krijgt elke foto een jaartal: typ het jaar, druk op Enter en de volgende foto verschijnt. Staat er een datum in het bestand of in de bestandsnaam, dan stelt het spel dat jaar voor. Kijk dat na, want bij scans klopt het vaak niet.
2. **Kopie bewaren.** Kies onderaan *Kopie bewaren*. Dat ene bestand bevat alle foto's en jaartallen.
3. **Nieuw spel.** Kies *Nieuw spel* op de laptop. De anderen scannen de QR-code met hun gsm en typen hun naam.
4. **Raden.** Tik op je gsm de plek op je lijn aan en leg vast. Juist, dan blijft de kaart liggen. Wie eerst genoeg kaarten heeft, wint.

De spelleider raadt niet mee, want die kent de jaren al. In de kamer kies je hoeveel foto's en liedjes er komen, de tijd per kaart, ploegen, en welke muziek.

Is een gsm de verbinding kwijt? Scan de code opnieuw, en je eigen tijdlijn is terug. Is de laptop herladen? Kies *Verder spelen*.

## De foto's en privacy

- De foto's staan **alleen in de browser van de laptop** waarop je ze toevoegt. Ze zitten niet in deze map, niet in git en niet op de website.
- Ze horen bij dat ene adres in die ene browser. Op een ander adres, in een andere browser of op een andere laptop begin je met een leeg fotoboek. Verhuizen doe je met *Kopie bewaren* en *Kopie openen*.
- Gebruik geen privévenster: dan zijn de foto's weg zodra je het sluit.
- Elke foto wordt verkleind en opnieuw getekend. Plaats, datum en toestel gaan daarbij verloren.
- Tijdens het spel gaan de foto's versleuteld van de laptop naar de gsm's in de kamer. Lukt dat niet rechtstreeks, bijvoorbeeld omdat een gsm op 4G zit, dan lopen ze versleuteld langs een tussenserver van PeerJS.
- Een gsm krijgt alleen de foto. Het jaartal en het bijschrift komen pas mee met het antwoord.
- Wie meespeelt, ziet de foto's en kan er dus een schermafbeelding van maken. Deel de kamercode alleen met je gezelschap.
- **Zet het `.tijdlijn`-bestand nooit in deze map of in een openbare repo.** Daar zitten de familiefoto's in. Git negeert die bestanden voor de zekerheid.

Het spel gebruikt drie diensten van buitenaf: Apple voor de liedjes en hoezen, PeerJS om de toestellen met elkaar te verbinden, en Google Fonts voor de letters. Er is dus internet nodig.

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

De tests:

```bash
npm test
```

## De naam veranderen

De naam staat op twee plaatsen: `NAME` in `js/config.js` en `<title>` in `index.html`. Laat `ROOMS` in `js/config.js` staan.

## Op GitHub Pages zetten

Dit is een gewone statische website zonder bouwstap, dus Pages kan de map tonen zoals ze is. Iedereen kan de code dan zien. De foto's niet, want die staan er niet in.

## Goed om te weten

- De laptop is het spel. Hou het tabblad open en vooraan, en laat de laptop niet in slaap vallen.
- De liedjes zijn fragmenten van 30 seconden. Bij een liedje telt het jaar waarin die opname uitkwam.
- Er kunnen 16 mensen meedoen.
- iPhone-foto's (HEIC) werken in elke browser. Het omzetten gebeurt op de laptop zelf en duurt ongeveer een seconde per foto.
- Foto's van voor 1950 krijgen hun eigen kleur op de lijn.

## Van anderen

- `js/vendor/heic-to.js`: [heic-to](https://github.com/hoppergee/heic-to), licentie LGPL-3.0 (zie `js/vendor/heic-to.LICENSE`).
- [PeerJS](https://peerjs.com), licentie MIT, geladen via jsDelivr.

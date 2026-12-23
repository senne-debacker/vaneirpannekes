// De naam van het spel staat alleen hier. De titels in index.html en
// insturen/index.html zijn de enige andere plekken; die ziet een zoekmachine of
// een gedeelde link.
export const NAME = 'Vaneir ne Kwis?';
export const TAGLINE = 'Hoor een liedje of zie een foto. Van wanneer is het?';

/** Voorvoegsel voor de kamers bij de tussenpersoon van PeerJS. Wijzig dit niet tijdens een spel. */
export const ROOMS = 'tijdlijn-fotos-v1-';

/**
 * Het Firebase-project waar ingestuurde foto's versleuteld wachten. Leeg: dan
 * staat insturen uit en werkt de rest gewoon. Beide zijn geen geheim. Wie wat
 * mag, staat in firestore.rules, en lezen kan alleen met de sleutel op de laptop
 * van de spelleider.
 */
export const INBOX = { project: 'vaneirpannekes', key: 'AIzaSyCw3EcjMUlsvUjYFjdVb7jnswmOQBamXBE' };
/** De naam waarmee de spelleider inlogt bij Firebase. Het is geen echt adres. Hij staat ook in firestore.rules. */
export const KEEPER = 'spelleider@example.com';

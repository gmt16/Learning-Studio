export const checklist = `# Sample
Audience: Beginners
## First
- [ ] start - Draft
- [O] wait - In progress
- [X] intro - First steps
  - Scope: Count shapes.
## Second
- [X] finish - Last steps
`;
export const html =
  "<!doctype html><html><body><h1>Count</h1><p>Two circles.</p><script>throw Error()</script></body></html>";
export const config = {
  version: 1,
  fonts: [],
  palette: {
    background: "#081B33",
    surface: "#102C4C",
    text: "#F1F5F9",
    muted: "#A9BED4",
    focus: "#56B4FF",
    mint: "#72E8C4",
    warning: "#FFCA68",
    error: "#FF7979",
  },
  voice: {
    id: "example",
    language: "en",
    settings: { speed: 1 },
    model: "example",
    format: "mp3_44100_128",
    creditsPerCharacter: 1,
  },
  pronunciations: {},
  attribution: "Test only",
};

# Course glossary

Read `<course>/Technical Glossary.md` for every generation and revision. Inventory the technical vocabulary that actually appears, including assumed terms, figure labels, table headings, code, titles, prompts, options, feedback and source descriptions. The renderer recognizes existing entries. The author identifies missing concepts and checks the intended sense in context.

Supply new entries in the `glossary` array of the same lesson JSON. Use an empty array when the existing vocabulary suffices. Example:

```json
{
  "id": "standard-deviation",
  "term": "standard deviation",
  "aliases": ["standard deviations"],
  "definition": "A measure of the spread of observations around their mean, expressed in the same units as the observations.",
  "source": "https://www.itl.nist.gov/div898/handbook/eda/section3/eda356.htm",
  "language": "en-US"
}
```

Choose the official term, a stable lowercase ID and a specific source actually consulted. Supply a short, independent definition in the lesson language. Include scope or version when it changes meaning. Record the consulted page title in the lesson JSON’s `glossarySourceTitles` object, keyed by its exact source URL. Include sources for reused entries and terms introduced by other definitions. One title serves every definition using that URL. The renderer can reuse a matching lesson reference’s title if it is the page title. Each definition displays the direct link on the next line with the page title as its text. Explanations of mechanisms, decisions and limitations belong in the teaching sections.

The course file stores one Markdown heading per sense with ID, language, aliases (a JSON list), scope, case sensitivity, source and definition. The workflow creates it on first render, merges under a course lock and writes atomically. Preserve its format and existing entries. Additional aliases for an unchanged sense are merged. Reusing an ID with conflicting content stops the render. An explicitly requested correction to a central entry keeps its ID. Revise a published HTML only when the user explicitly identifies that lesson, then check its quiz and regenerate or reconcile its cards. A glossary change never initiates a bulk update.

## Match and review occurrences

- Add plurals, abbreviations, expansions and synonyms explicitly. Matching uses word boundaries and prefers the longest matching compound. Set `caseSensitive: true` for case-sensitive terms. Give overlapping senses distinct IDs and `scope` values. Use separate IDs and definitions for an explicitly requested language.
- Choose an ambiguous sense in author text with `[[term-id|visible form]]`. Use `[[ordinary|visible form]]` for a reviewed everyday use. Keep a compound in a single text node and use literal UTF-8 for technical names. Resolve remaining unknown terms before delivery.
- The generated `#term-<id>` is the shared destination. Every use receives its own `occ-<id>-<n>`. Definitions can introduce other defined terms. The defining name itself is the destination. Existing links, labels, buttons, code and SVG receive adjacent glossary controls; hidden markup, URLs and executable source are outside the reading surface. Keep the adjacent arrow. On pointer hover or keyboard focus, show the canonical term spelled as in its local glossary entry, including when the occurrence is an alias. Clicking or tapping the arrow follows the existing local link. Supply a visible caption or text equivalent for meaningful nontext diagrams.
- Review the saved local subset for missing technical vocabulary, misleading matches and circular definitions. Check representative occurrences in teaching text, questions, options, revealed feedback, code and source titles. Return to reading must preserve the selected answers, score and keyboard focus. Opening an isolated HTML requires no course files to consult definitions.

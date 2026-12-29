# Where the books come from

| Source | Used for | Terms |
| --- | --- | --- |
| [Standard Ebooks](https://standardebooks.org) | Most Western classics, and their cover paintings | Texts are public domain in the US; their own work is dedicated to the public domain (CC0) |
| [Project Gutenberg](https://www.gutenberg.org) | English translations of Indian and Buddhist texts, several trading and self-help books | Public domain in the US. Gutenberg's notices and name are removed from the text, as its licence asks when a book is redistributed on its own |
| [DharmicData](https://github.com/bhavykhatri/DharmicData) | Sanskrit and Awadhi originals, and Griffith's Samaveda | Database under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). The bundled files are an altered version: only the source verses are taken (none of its modern translations or commentary), misplaced vowel signs are repaired, and verses are laid out afresh. That derived data is offered under the same licence |

The Mahabharata and Vishnu Purana came by way of [Kathaveda](https://github.com/jagdishak-hub/Kathaveda)'s copy of the Gutenberg texts, and the other Gutenberg books by way of GITenberg and [bhadradian-bazaar/library](https://github.com/bhadradian-bazaar/library).

## Copyright

The shelf was chosen so that each book is public domain in the United States (published 1930 or earlier, or never renewed) and its named author and translator died in 1965 or earlier, which covers India and other life + 60 countries. Those dates were checked from general knowledge, not by a lawyer. Countries with longer terms may differ. Autobiography of a Yogi (1946) relies on its US copyright not having been renewed, as Project Gutenberg records.

## Rebuilding

`node scripts/build-library.js <sources-dir> [id …]` expects:

```
<sources-dir>/se/<repo>            clones of github.com/standardebooks/<repo>
<sources-dir>/src/<repo>           clones of github.com/GITenberg/<repo>
<sources-dir>/src/library          clone of bhadradian-bazaar/library
<sources-dir>/src/Kathaveda        clone of jagdishak-hub/Kathaveda
<sources-dir>/gut/<id>.epub        www.gutenberg.org/ebooks/<id>.epub3.images
<sources-dir>/DharmicData          clone of bhavykhatri/DharmicData
```

The repository names are in `scripts/shelf.js`. ImageMagick's `convert` is needed for the cover paintings.

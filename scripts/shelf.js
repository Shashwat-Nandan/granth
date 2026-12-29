// The bundled shelf. Every book is out of copyright in the United States
// (published 1930 or earlier, or never renewed) and, because its author and
// translator died in 1965 or earlier, in India and other life + 60 countries.
//
// from: se  = Standard Ebooks repository     lib = Gutenberg EPUB in the "library" checkout
//       epub = EPUB downloaded from Gutenberg
//       pg  = GITenberg repository (HTML)    dd  = DharmicData JSON     kv = Kathaveda JSON
const b = (id, section, title, author, year, from, about, more = {}) => ({ id, section, title, author, year, from, about, ...more });

export const SECTIONS = [
  { id: 'scripture', name: 'Vedas & scripture', about: 'The Vedas, the Upanishads, the Gita and other sacred texts, in the original and in English.' },
  { id: 'mythology', name: 'Mythology & epics', about: 'Gods, heroes and long journeys, from Ayodhya and Kurukshetra to Troy.' },
  { id: 'trading', name: 'Trading & wealth', about: 'Markets, manias, money and the people who chase it.' },
  { id: 'selfhelp', name: 'Self-help', about: 'Short, practical books on habits, time, character and purpose.' },
  { id: 'philosophy', name: 'Philosophy', about: 'How to live, think and govern.' },
  { id: 'fiction', name: 'Classic fiction', about: 'Novels and stories that never went out of print.' },
  { id: 'ideas', name: 'Science & ideas', about: 'Books that changed how people understand the world.' },
];

export const BOOKS = [
  b('gita', 'scripture', 'Bhagavad Gita', 'Vyasa', 1885, 'lib:Hindu/Bhagavad Gita - The Song Celestial - Edwin Arnold', 'On the edge of battle, Arjuna puts down his bow and Krishna answers his doubts. Edwin Arnold’s verse translation, The Song Celestial, is the one Gandhi first read.', { by: 'Edwin Arnold', motif: 'chakra', color: 'peacock', featured: true }),
  b('gita-sanskrit', 'scripture', 'श्रीमद्भगवद्गीता', 'व्यास', null, 'dd:gita', 'All eighteen chapters in the original Sanskrit, verse by verse.', { en: 'Shrimad Bhagavad Gita (Sanskrit)', lang: 'sa', motif: 'lotus', color: 'marigold' }),
  b('upanishads', 'scripture', 'The Upanishads', 'Swami Paramananda', 1919, 'lib:Hindu/The Upanishads', 'The Isa, Katha and Kena Upanishads with a short commentary: conversations about the self, death and what lies beneath both.', { byline: 'translator', motif: 'lotus', color: 'plum', levels: ['h1', 'h2'], group: /^(Isa|Katha|Kena|Mundaka)-Upanishad$/i }),
  b('rigveda', 'scripture', 'ऋग्वेदः', 'वैदिक ऋषयः', null, 'dd:rigveda', 'The oldest of the Vedas: ten mandalas of hymns to Agni, Indra, Soma and the dawn, in accented Sanskrit.', { en: 'Rigveda (Sanskrit)', lang: 'sa', motif: 'flame', color: 'vermilion' }),
  b('yajurveda', 'scripture', 'यजुर्वेदः', 'वैदिक ऋषयः', null, 'dd:yajurveda', 'The Veda of ritual. The Shukla Yajurveda, Madhyandina recension, in forty chapters.', { en: 'Yajurveda (Sanskrit)', lang: 'sa', motif: 'sun', color: 'plum' }),
  b('samaveda', 'scripture', 'Hymns of the Samaveda', 'Ralph T. H. Griffith', 1895, 'dd:samaveda', 'The Veda of song: verses arranged for chanting at the Soma sacrifice, in English.', { byline: 'translator', motif: 'waves', color: 'indigo' }),
  b('atharvaveda', 'scripture', 'अथर्ववेदः', 'वैदिक ऋषयः', null, 'dd:atharvaveda', 'Hymns, charms and speculation from everyday life: healing, harvest, marriage, kingship. Shaunaka recension.', { en: 'Atharvaveda (Sanskrit)', lang: 'sa', motif: 'tree', color: 'leaf' }),
  b('yoga-sutras', 'scripture', 'The Yoga Sutras of Patanjali', 'Patanjali', 1912, 'lib:Hindu/Yoga Sutras of Patanjali', 'The founding text of yoga as a discipline of mind, with Charles Johnston’s plain commentary on each sutra.', { by: 'Charles Johnston', motif: 'chakra', color: 'leaf' }),
  b('dhammapada', 'scripture', 'The Dhammapada', 'The Buddha', 1881, 'lib:Buddhist/Dhammapada - Max Muller', 'The best-loved book of the Buddhist canon: 423 short verses on thought, anger, craving and peace.', { by: 'F. Max Müller', motif: 'chakra', color: 'marigold' }),
  b('gospel-of-buddha', 'scripture', 'The Gospel of Buddha', 'Paul Carus', 1894, 'lib:Buddhist/The Gospel of Buddha - Paul Carus', 'The life and teaching of the Buddha, retold as one continuous story from the old records.', { motif: 'tree', color: 'vermilion' }),
  b('tao-te-ching', 'scripture', 'Tao Te Ching', 'Laozi', 1891, 'se:laozi_tao-te-ching_james-legge', 'Eighty-one brief chapters on the way that cannot be named, and on ruling and living by doing less.', { by: 'James Legge' }),

  b('ramayan', 'mythology', 'The Ramayan of Valmiki', 'Valmiki', 1874, 'lib:Hindu/The Ramayan of Valmiki', 'Rama’s exile, Sita’s abduction, Hanuman’s leap and the war for Lanka, in Griffith’s full English verse.', { by: 'Ralph T. H. Griffith', motif: 'bow', color: 'vermilion' }),
  b('mahabharata', 'mythology', 'The Mahabharata', 'Vyasa', 1896, 'kv:mahabharata-english', 'All eighteen books of the longest epic ever composed: the Pandavas, the Kauravas and the war at Kurukshetra, complete in English prose.', { by: 'Kisari Mohan Ganguli', motif: 'chakra', color: 'indigo' }),
  b('ramcharitmanas', 'mythology', 'श्रीरामचरितमानस', 'गोस्वामी तुलसीदास', 1574, 'dd:ramcharitmanas', 'Tulsidas’s Ramayana, sung across north India for four centuries. All seven kands in Awadhi.', { en: 'Ramcharitmanas (Awadhi)', lang: 'awa', motif: 'bow', color: 'marigold' }),
  b('ramayana-sanskrit', 'mythology', 'वाल्मीकीय रामायणम्', 'वाल्मीकि', null, 'dd:ramayana', 'Valmiki’s Ramayana in the original Sanskrit: seven kandas and about 23,500 shlokas.', { en: 'Valmiki Ramayana (Sanskrit)', lang: 'sa', motif: 'bow', color: 'leaf' }),
  b('vishnu-purana', 'mythology', 'The Vishnu Purana', 'Manmatha Nath Dutt', 1894, 'kv:vishnu-english', 'Creation, the churning of the ocean, the avatars of Vishnu and the life of Krishna: one of the eighteen great Puranas.', { byline: 'translator', motif: 'waves', color: 'peacock' }),
  b('bhagavata-purana', 'mythology', 'A Study of the Bhagavata Purana', 'Purnendu Narayana Sinha', 1901, 'epub:gut/39442.epub', 'The Bhagavata Purana retold skandha by skandha, from creation to the life of Krishna, with commentary.', { motif: 'peacock', color: 'peacock' }),
  b('indian-myth', 'mythology', 'Indian Myth and Legend', 'Donald A. Mackenzie', 1913, 'pg:Indian-Myth-and-Legend_47228/47228-h/47228-h.htm', 'A readable tour of the gods, demons and heroes of India, from Indra to the epics.', { motif: 'peacock', color: 'plum' }),
  b('indian-epics', 'mythology', 'The Great Indian Epics', 'John Campbell Oman', 1894, 'lib:Hindu/The Great Indian Epics', 'The Ramayana and the Mahabharata told in brief. A good place to start before the full epics.', { motif: 'sun', color: 'rani' }),
  b('bulfinch', 'mythology', 'Bulfinch’s Mythology', 'Thomas Bulfinch', 1867, 'se:thomas-bulfinch_bulfinchs-mythology', 'Greek and Roman gods, King Arthur’s knights and the legends of Charlemagne in one volume.'),
  b('iliad', 'mythology', 'The Iliad', 'Homer', 1870, 'se:homer_the-iliad_william-cullen-bryant', 'The rage of Achilles in the tenth year of the Trojan War.', { by: 'William Cullen Bryant' }),
  b('odyssey', 'mythology', 'The Odyssey', 'Homer', 1871, 'se:homer_the-odyssey_william-cullen-bryant', 'Ten years, one ship and a great many monsters: Odysseus tries to get home.', { by: 'William Cullen Bryant' }),
  b('aeneid', 'mythology', 'The Aeneid', 'Virgil', 1697, 'se:virgil_the-aeneid_john-dryden', 'A refugee from burning Troy founds the people who will become Rome.', { by: 'John Dryden' }),
  b('aesop', 'mythology', 'Fables', 'Aesop', 1912, 'se:aesop_fables_v-s-vernon-jones', 'Foxes, crows, lions and their very human mistakes.', { by: 'V. S. Vernon Jones' }),

  b('stock-operator', 'trading', 'Reminiscences of a Stock Operator', 'Edwin Lefèvre', 1923, 'epub:gut/60979.epub', 'From bucket shops to cornering cotton: the thinly disguised life of Jesse Livermore, and still the book traders quote most.', { motif: 'candles', color: 'marigold' }),
  b('popular-delusions', 'trading', 'Extraordinary Popular Delusions and the Madness of Crowds', 'Charles Mackay', 1852, 'pg:Memoirs-of-Extraordinary-Popular-Delusions-and-the-Madness-of-Crowds_24518/24518-h/24518-h.htm', 'Tulip mania, the South Sea bubble and the Mississippi scheme. Traders have been handing this one to beginners for over a century.', { motif: 'candles', color: 'rani' }),
  b('lombard-street', 'trading', 'Lombard Street', 'Walter Bagehot', 1873, 'txt:Lombard-Street--A-Description-of-the-Money-Market_4359/4359.txt', 'How a money market works and what a central bank must do in a panic. Still quoted in every crisis.', { motif: 'candles', color: 'indigo' }),
  b('stock-exchange-within', 'trading', 'The Stock Exchange from Within', 'William C. Van Antwerp', 1913, 'epub:gut/60082.epub', 'A New York broker explains the exchange floor, short selling, bears and panics to a suspicious public.', { motif: 'candles', color: 'leaf' }),
  b('wealth-of-nations', 'trading', 'The Wealth of Nations', 'Adam Smith', 1776, 'se:adam-smith_the-wealth-of-nations', 'The book that founded economics: markets, prices, trade and the division of labour.'),
  b('money-getting', 'trading', 'The Art of Money Getting', 'P. T. Barnum', 1880, 'se:p-t-barnum_the-art-of-money-getting', 'Twenty blunt rules from the greatest showman: avoid debt, persevere, advertise.'),
  b('getting-rich', 'trading', 'The Science of Getting Rich', 'Wallace D. Wattles', 1910, 'pg:The-Science-of-Getting-Rich_59844/59844-h/59844-h.htm', 'The short 1910 classic behind a century of books on money and mindset.', { motif: 'sun', color: 'marigold' }),
  b('the-pit', 'trading', 'The Pit', 'Frank Norris', 1903, 'se:frank-norris_the-pit', 'A novel of the Chicago grain exchange, where one speculator tries to corner the world’s wheat.'),
  b('the-financier', 'trading', 'The Financier', 'Theodore Dreiser', 1912, 'se:theodore-dreiser_the-financier', 'Frank Cowperwood learns how money moves and climbs on it, until the panic of 1871.'),
  b('the-titan', 'trading', 'The Titan', 'Theodore Dreiser', 1914, 'se:theodore-dreiser_the-titan', 'Cowperwood starts again in Chicago, and sets out to own its streetcars.'),
  b('economic-consequences', 'trading', 'The Economic Consequences of the Peace', 'John Maynard Keynes', 1919, 'se:john-maynard-keynes_the-economic-consequences-of-the-peace', 'Keynes walks out of Versailles and explains, accurately, what will go wrong.'),
  b('leisure-class', 'trading', 'The Theory of the Leisure Class', 'Thorstein Veblen', 1899, 'se:thorstein-veblen_the-theory-of-the-leisure-class', 'Why people buy expensive things: the book that gave us “conspicuous consumption”.'),
  b('progress-and-poverty', 'trading', 'Progress and Poverty', 'Henry George', 1879, 'se:henry-george_progress-and-poverty', 'Why does poverty persist while wealth grows? George’s answer is land.'),

  b('as-a-man-thinketh', 'selfhelp', 'As a Man Thinketh', 'James Allen', 1903, 'pg:As-a-Man-Thinketh_4507/4507-h/4507-h.htm', 'An hour’s read on how thought shapes character, health and circumstance.', { motif: 'lotus', color: 'rani' }),
  b('self-help', 'selfhelp', 'Self-Help', 'Samuel Smiles', 1859, 'epub:gut/935.epub', 'The Victorian bestseller that named the whole genre: lives of inventors, potters and engineers who kept going.', { motif: 'mountain', color: 'indigo' }),
  b('24-hours', 'selfhelp', 'How to Live on 24 Hours a Day', 'Arnold Bennett', 1908, 'pg:How-to-Live-on-24-Hours-a-Day_2274', 'Everyone gets the same daily ration of time. Bennett’s funny, practical plan for using yours.', { motif: 'sun', color: 'peacock' }),
  b('meditations', 'selfhelp', 'Meditations', 'Marcus Aurelius', 1862, 'se:marcus-aurelius_meditations_george-long', 'Private notes from a Roman emperor to himself on staying calm, fair and useful.', { by: 'George Long' }),
  b('epictetus', 'selfhelp', 'The Enchiridion and Short Works', 'Epictetus', 1877, 'se:epictetus_short-works_george-long', 'Some things are up to us and some are not. The Stoic handbook, by a man born into slavery.', { by: 'George Long' }),
  b('seneca', 'selfhelp', 'Dialogues', 'Seneca', 1889, 'se:seneca_dialogues_aubrey-stewart', 'On the shortness of life, on anger, on the happy life: Stoic advice written to friends.', { by: 'Aubrey Stewart' }),
  b('emerson', 'selfhelp', 'Essays', 'Ralph Waldo Emerson', 1844, 'se:ralph-waldo-emerson_essays', 'Includes “Self-Reliance”, still the strongest case for trusting your own mind.'),
  b('franklin', 'selfhelp', 'The Autobiography of Benjamin Franklin', 'Benjamin Franklin', 1791, 'se:benjamin-franklin_the-autobiography-of-benjamin-franklin', 'A runaway apprentice builds himself with thirteen virtues and a daily chart.'),
  b('walden', 'selfhelp', 'Walden', 'Henry David Thoreau', 1854, 'se:henry-david-thoreau_walden', 'Two years in a cabin by a pond, finding out how little is enough.'),
  b('up-from-slavery', 'selfhelp', 'Up from Slavery', 'Booker T. Washington', 1901, 'se:booker-t-washington_up-from-slavery', 'From enslaved child to founder of Tuskegee: a life built through education.'),
  b('yogi', 'selfhelp', 'Autobiography of a Yogi', 'Paramahansa Yogananda', 1946, 'lib:Hindu/Autobiography of a Yogi - Yogananda', 'Saints, gurus and miracles on the road from Gorakhpur to California. The 1946 first edition.', { motif: 'mountain', color: 'marigold' }),
  b('the-prophet', 'selfhelp', 'The Prophet', 'Kahlil Gibran', 1923, 'se:kahlil-gibran_the-prophet', 'Before he sails home, Almustafa speaks on love, work, children, joy and sorrow.'),

  b('art-of-war', 'philosophy', 'The Art of War', 'Sun Tzu', 1910, 'se:sun-tzu_the-art-of-war_lionel-giles', 'Thirteen chapters on winning, ideally without fighting.', { by: 'Lionel Giles' }),
  b('the-prince', 'philosophy', 'The Prince', 'Niccolò Machiavelli', 1908, 'se:niccolo-machiavelli_the-prince_w-k-marriott', 'How power is really gained and kept, by someone who had just lost his.', { by: 'W. K. Marriott' }),
  b('plato', 'philosophy', 'Dialogues', 'Plato', 1871, 'se:plato_dialogues_benjamin-jowett', 'Socrates questions everyone, including his judges. Includes the Apology, the Symposium and the Republic.', { by: 'Benjamin Jowett' }),
  b('nicomachean-ethics', 'philosophy', 'Nicomachean Ethics', 'Aristotle', 1881, 'se:aristotle_nicomachean-ethics_f-h-peters', 'What is a good life, and how do you practise one?', { by: 'F. H. Peters' }),
  b('discourses', 'philosophy', 'Discourses', 'Epictetus', 1877, 'se:epictetus_discourses_george-long', 'The classroom talks behind the Stoic handbook.', { by: 'George Long' }),
  b('zarathustra', 'philosophy', 'Thus Spake Zarathustra', 'Friedrich Nietzsche', 1909, 'se:friedrich-nietzsche_thus-spake-zarathustra_thomas-common', 'A prophet comes down the mountain with uncomfortable news.', { by: 'Thomas Common' }),
  b('beyond-good-and-evil', 'philosophy', 'Beyond Good and Evil', 'Friedrich Nietzsche', 1906, 'se:friedrich-nietzsche_beyond-good-and-evil_helen-zimmern', 'Aphorisms that take a hammer to comfortable morality.', { by: 'Helen Zimmern' }),
  b('confession', 'philosophy', 'A Confession', 'Leo Tolstoy', 1921, 'se:leo-tolstoy_a-confession_aylmer-maude', 'At the height of his fame Tolstoy asks what it is all for.', { by: 'Aylmer Maude' }),

  b('gitanjali', 'fiction', 'Gitanjali', 'Rabindranath Tagore', 1912, 'se:rabindranath-tagore_gitanjali', 'The song offerings that won Tagore the Nobel Prize, in his own English.'),
  b('home-and-world', 'fiction', 'The Home and the World', 'Rabindranath Tagore', 1919, 'se:rabindranath-tagore_the-home-and-the-world_surendranath-tagore', 'A marriage, a charismatic nationalist and the Swadeshi movement in Bengal.', { by: 'Surendranath Tagore' }),
  b('jungle-book', 'fiction', 'The Jungle Book', 'Rudyard Kipling', 1894, 'se:rudyard-kipling_the-jungle-book', 'Mowgli, Baloo, Bagheera and Rikki-Tikki-Tavi.'),
  b('kim', 'fiction', 'Kim', 'Rudyard Kipling', 1901, 'se:rudyard-kipling_kim', 'An orphan, a lama and the Great Game along the Grand Trunk Road.'),
  b('sherlock-holmes', 'fiction', 'The Adventures of Sherlock Holmes', 'Arthur Conan Doyle', 1892, 'se:arthur-conan-doyle_the-adventures-of-sherlock-holmes', 'Twelve cases from 221B Baker Street.'),
  b('pride-and-prejudice', 'fiction', 'Pride and Prejudice', 'Jane Austen', 1813, 'se:jane-austen_pride-and-prejudice', 'Elizabeth Bennet and Mr. Darcy get each other wrong, then right.'),
  b('frankenstein', 'fiction', 'Frankenstein', 'Mary Shelley', 1818, 'se:mary-shelley_frankenstein', 'A student makes a living being and refuses to look after it.'),
  b('dracula', 'fiction', 'Dracula', 'Bram Stoker', 1897, 'se:bram-stoker_dracula', 'Letters, diaries and ship’s logs close in on a very old count.'),
  b('crime-and-punishment', 'fiction', 'Crime and Punishment', 'Fyodor Dostoevsky', 1914, 'se:fyodor-dostoevsky_crime-and-punishment_constance-garnett', 'A student commits a murder he has reasoned himself into.', { by: 'Constance Garnett' }),
  b('tale-of-two-cities', 'fiction', 'A Tale of Two Cities', 'Charles Dickens', 1859, 'se:charles-dickens_a-tale-of-two-cities', 'London, Paris and the Revolution.'),
  b('dorian-gray', 'fiction', 'The Picture of Dorian Gray', 'Oscar Wilde', 1891, 'se:oscar-wilde_the-picture-of-dorian-gray', 'He stays young; the painting does not.'),
  b('gatsby', 'fiction', 'The Great Gatsby', 'F. Scott Fitzgerald', 1925, 'se:f-scott-fitzgerald_the-great-gatsby', 'New money, old love and a green light across the bay.'),
  b('alice', 'fiction', 'Alice’s Adventures in Wonderland', 'Lewis Carroll', 1865, 'se:lewis-carroll_alices-adventures-in-wonderland_john-tenniel', 'Down the rabbit hole, with a pack of cards waiting at the end.'),
  b('treasure-island', 'fiction', 'Treasure Island', 'Robert Louis Stevenson', 1883, 'se:robert-louis-stevenson_treasure-island', 'A map, a mutiny and Long John Silver.'),
  b('time-machine', 'fiction', 'The Time Machine', 'H. G. Wells', 1895, 'se:h-g-wells_the-time-machine', 'A Victorian inventor visits the year 802,701.'),

  b('origin-of-species', 'ideas', 'On the Origin of Species', 'Charles Darwin', 1859, 'se:charles-darwin_the-origin-of-species', 'Natural selection, argued patiently from pigeons to the whole tree of life.'),
  b('varieties', 'ideas', 'The Varieties of Religious Experience', 'William James', 1902, 'se:william-james_the-varieties-of-religious-experience', 'A psychologist takes saints, mystics and converts seriously.'),
];

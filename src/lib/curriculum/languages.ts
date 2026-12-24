/**
 * The UK modern foreign language courses: AQA and Pearson Edexcel GCSE and A-Level French,
 * German and Spanish. OCR withdrew from all three in 2016, so it offers none of them.
 *
 * Each course's topics and subtopics, as the topics seed (scripts/generate-language-curriculum.ts)
 * writes them and majorTopics.ts validates them. Read from the boards' specifications on
 * 23 December 2026:
 *
 * - AQA GCSE 8652/8662/8692 (first exams 2026): three themes, the topics under each as its
 *   subtopics. All three languages share them word for word.
 * - Edexcel GCSE 1FR1/1GN1/1SP1 Issue 2 (first exams 2026): six thematic contexts. Its
 *   subtopics are the specification's own list of subjects ("family", "places in town"...),
 *   which it says may be taught under any context; each is filed under the one it fits best.
 * - AQA A-Level 7652/7662/7692: four themes (3.1.1 to 3.2.2) and their sub-themes, in English
 *   as AQA heads them. Each language has its own.
 * - Edexcel A-Level 9FR0/9GN0/9SP0: four themes and their sub-themes, in the language, as
 *   Pearson prints them.
 *
 * A-Level set works (literary texts and films, from each specification's prescribed list) are
 * topics too, so a full mock's essay block can resolve them, with the four aspects Pearson's
 * Paper 2 criteria name as subtopics. Grammar is a topic at every level: both boards list it
 * beside the themes as content the papers sample.
 *
 * Names are seeded names: renaming one here without a migration breaks the course's full mock.
 */

export const LANGUAGES = { french: 'French', german: 'German', spanish: 'Spanish' } as const;
export type LanguageSubject = keyof typeof LANGUAGES;

export const isLanguageSubject = (subject?: string | null): subject is LanguageSubject =>
  !!subject && subject in LANGUAGES;

/** "French", for a language subject slug; null for any other subject. */
export const languageOf = (subject?: string | null) => (isLanguageSubject(subject) ? LANGUAGES[subject] : null);

/** Letters an English keyboard lacks, offered beside the answer box on a language course. */
export const ACCENTS: Record<LanguageSubject, string[]> = {
  french: ['é', 'è', 'ê', 'à', 'â', 'ç', 'î', 'ï', 'ô', 'ù', 'û', 'ë', 'œ'],
  german: ['ä', 'ö', 'ü', 'ß', 'Ä', 'Ö', 'Ü'],
  spanish: ['á', 'é', 'í', 'ó', 'ú', 'ñ', 'ü', '¿', '¡'],
};

export type LanguageTopic = { name: string; subtopics: string[] };

const GRAMMAR = 'Grammar';

const AQA_GCSE_THEMES: LanguageTopic[] = [
  {
    name: 'People and lifestyle',
    subtopics: ['Identity and relationships with others', 'Healthy living and lifestyle', 'Education and work'],
  },
  {
    name: 'Popular culture',
    subtopics: ['Free-time activities', 'Customs, festivals and celebrations', 'Celebrity culture'],
  },
  {
    name: 'Communication and the world around us',
    subtopics: [
      'Travel and tourism, including places of interest',
      'Media and technology',
      'The environment and where people live',
    ],
  },
];

const EDEXCEL_GCSE_THEMES: LanguageTopic[] = [
  { name: 'My personal world', subtopics: ['Family', 'Friends', 'Relationships', 'Equality'] },
  { name: 'Lifestyle and wellbeing', subtopics: ['Food and drink', 'Sports', 'Physical wellbeing', 'Mental wellbeing'] },
  { name: 'My neighbourhood', subtopics: ['Places in town', 'Shopping', 'The natural world', 'Environmental issues'] },
  { name: 'Media and technology', subtopics: ['Social media and gaming', 'Music', 'TV and film'] },
  { name: 'Studying and my future', subtopics: ['School', 'The future', 'Opportunities (work, travel)'] },
  { name: 'Travel and tourism', subtopics: ['Transport', 'Accommodation', 'Tourist attractions'] },
];

const GCSE_GRAMMAR: Record<LanguageSubject, string[]> = {
  french: [
    'Nouns, articles and gender',
    'Adjectives and agreement',
    'Adverbs and comparisons',
    'Pronouns',
    'The present tense',
    'The perfect and imperfect tenses',
    'The future and conditional',
    'Negatives, questions and prepositions',
  ],
  german: [
    'Nouns, gender and plurals',
    'Cases, articles and prepositions',
    'Adjectives and adjective endings',
    'Pronouns',
    'The present tense and modal verbs',
    'The perfect and imperfect tenses',
    'The future and conditional',
    'Word order and conjunctions',
  ],
  spanish: [
    'Nouns, articles and gender',
    'Adjectives and agreement',
    'Adverbs and comparisons',
    'Pronouns',
    'The present tense, ser and estar',
    'The preterite and imperfect tenses',
    'The future and conditional',
    'Negatives, questions and prepositions',
  ],
};

const A_LEVEL_GRAMMAR: Record<LanguageSubject, string[]> = {
  french: [
    'Past tenses: perfect, imperfect and pluperfect',
    'Future, conditional and future perfect',
    'The subjunctive',
    'The passive voice',
    'Object, relative and emphatic pronouns',
    'Infinitive constructions and the present participle',
    'Negatives and complex sentences',
  ],
  german: [
    'Cases and adjective endings',
    'Tenses: perfect, imperfect and pluperfect',
    'The subjunctive (Konjunktiv I and II)',
    'The passive voice',
    'Word order in main and subordinate clauses',
    'Relative pronouns and clauses',
    'Modal verbs and infinitive constructions',
  ],
  spanish: [
    'Past tenses: preterite, imperfect and pluperfect',
    'Future, conditional and perfect tenses',
    'The present and imperfect subjunctive',
    'The passive voice and impersonal se',
    'Object and relative pronouns',
    'Ser and estar',
    'Por and para, and complex sentences',
  ],
};

const AQA_A_LEVEL_THEMES: Record<LanguageSubject, LanguageTopic[]> = {
  french: [
    {
      name: 'Aspects of French-speaking society: current trends',
      subtopics: ['The changing nature of family', "The 'cyber-society'", 'The place of voluntary work'],
    },
    {
      name: 'Aspects of French-speaking society: current issues',
      subtopics: ['Positive features of a diverse society', 'Life for the marginalised', 'How criminals are treated'],
    },
    {
      name: 'Artistic culture in the French-speaking world',
      subtopics: ['A culture proud of its heritage', 'Contemporary francophone music', 'Cinema: the 7th art form'],
    },
    {
      name: 'Aspects of political life in the French-speaking world',
      subtopics: [
        'Teenagers, the right to vote and political commitment',
        'Demonstrations, strikes: who holds the power?',
        'Politics and immigration',
      ],
    },
  ],
  german: [
    {
      name: 'Aspects of German-speaking society',
      subtopics: [
        'The changing state of the family',
        'The digital world',
        'Youth culture: fashion and trends, music, television',
      ],
    },
    { name: 'Multiculturalism in German-speaking society', subtopics: ['Immigration', 'Integration', 'Racism'] },
    {
      name: 'Artistic culture in the German-speaking world',
      subtopics: ['Festivals and traditions', 'Art and architecture', 'Cultural life in Berlin, past and present'],
    },
    {
      name: 'Aspects of political life in the German-speaking world',
      subtopics: ['Germany and the European Union', 'Politics and youth', 'German re-unification and its consequences'],
    },
  ],
  spanish: [
    { name: 'Aspects of Hispanic society', subtopics: ['Modern and traditional values', 'Cyberspace', 'Equal rights'] },
    { name: 'Multiculturalism in Hispanic society', subtopics: ['Immigration', 'Racism', 'Integration'] },
    {
      name: 'Artistic culture in the Hispanic world',
      subtopics: ['Modern day idols', 'Spanish regional identity', 'Cultural heritage'],
    },
    {
      name: 'Aspects of political life in the Hispanic world',
      subtopics: ["Today's youth, tomorrow's citizens", 'Monarchies and dictatorships', 'Popular movements'],
    },
  ],
};

const EDEXCEL_A_LEVEL_THEMES: Record<LanguageSubject, LanguageTopic[]> = {
  french: [
    {
      name: 'Les changements dans la société française',
      subtopics: ['Les changements dans les structures familiales', "L'éducation", 'Le monde du travail'],
    },
    {
      name: 'La culture politique et artistique dans les pays francophones',
      subtopics: ['La musique', 'Les médias', 'Les festivals et les traditions'],
    },
    {
      name: "L'immigration et la société multiculturelle française",
      subtopics: [
        "L'impact positif de l'immigration sur la société française",
        "Répondre aux défis de l'immigration et de l'intégration en France",
        "L'extrême droite",
      ],
    },
    {
      name: "L'Occupation et la Résistance",
      subtopics: ['La France occupée', 'Le régime de Vichy', 'La Résistance'],
    },
  ],
  german: [
    {
      name: 'Gesellschaftliche Entwicklung in Deutschland',
      subtopics: ['Natur und Umwelt', 'Bildung', 'Die Welt der Arbeit'],
    },
    {
      name: 'Politische und künstlerische Kultur im deutschen Sprachraum',
      subtopics: ['Musik', 'Die Medien', 'Die Rolle von Festen und Traditionen'],
    },
    {
      name: 'Immigration und die deutsche multikulturelle Gesellschaft',
      subtopics: [
        'Die positive Auswirkung von Immigration',
        'Die Herausforderungen von Immigration und Integration',
        'Die staatliche und soziale Reaktion zur Immigration',
      ],
    },
    {
      name: 'Die Wiedervereinigung Deutschlands',
      subtopics: [
        'Die Gesellschaft in der DDR vor der Wiedervereinigung',
        'Ereignisse vor der Wiedervereinigung',
        'Deutschland seit der Wiedervereinigung',
      ],
    },
  ],
  spanish: [
    {
      name: 'La evolución de la sociedad española',
      subtopics: ['El cambio en la estructura familiar', 'El mundo laboral', 'El impacto turístico en España'],
    },
    {
      name: 'La cultura política y artística en el mundo hispanohablante',
      subtopics: ['La música', 'Los medios de comunicación', 'Los festivales y las tradiciones'],
    },
    {
      name: 'La inmigración y la sociedad multicultural española',
      subtopics: [
        'El impacto positivo de la inmigración en la sociedad española',
        'Enfrentando los desafíos de la inmigración y la integración en España',
        'La reacción social y pública hacia la inmigración en España',
      ],
    },
    {
      name: 'La dictadura franquista y la transición a la democracia',
      subtopics: [
        'La Guerra Civil y el ascenso de Franco (1936-1939)',
        'La dictadura franquista',
        'La transición de la dictadura a la democracia',
      ],
    },
  ],
};

/** A-Level set works as topic names: "Title (Author)" for a text, "Title (film, Director)" for a film. */
type Works = { texts: [string, string][]; films: [string, string][] };

const AQA_WORKS: Record<LanguageSubject, Works> = {
  french: {
    texts: [
      ['Le Tartuffe', 'Molière'],
      ['Candide', 'Voltaire'],
      ['Boule de Suif et autres contes de la guerre', 'Guy de Maupassant'],
      ["L'étranger", 'Albert Camus'],
      ['Bonjour tristesse', 'Françoise Sagan'],
      ['Élise ou la vraie vie', 'Claire Etcherelli'],
      ['Un sac de billes', 'Joseph Joffo'],
      ['Kiffe kiffe demain', 'Faïza Guène'],
      ['Un secret', 'Philippe Grimbert'],
      ['No et moi', 'Delphine de Vigan'],
    ],
    films: [
      ['Les 400 coups', 'François Truffaut'],
      ['Au revoir les enfants', 'Louis Malle'],
      ['La Haine', 'Mathieu Kassovitz'],
      ["L'auberge espagnole", 'Cédric Klapisch'],
      ['Un long dimanche de fiançailles', 'Jean-Pierre Jeunet'],
      ['Entre les murs', 'Laurent Cantet'],
    ],
  },
  german: {
    texts: [
      ['Die verlorene Ehre der Katharina Blum', 'Heinrich Böll'],
      ['Mutter Courage und ihre Kinder', 'Bertolt Brecht'],
      ['Der Besuch der alten Dame', 'Friedrich Dürrenmatt'],
      ['Andorra', 'Max Frisch'],
      ['Gedichte: Buch der Lieder', 'Heinrich Heine'],
      ['Zonenkinder', 'Jana Hensel'],
      ['Die Verwandlung', 'Franz Kafka'],
      ['Russendisko', 'Wladimir Kaminer'],
      ['Fundbüro', 'Siegfried Lenz'],
      ['Der Vorleser', 'Bernhard Schlink'],
    ],
    films: [
      ['Good bye, Lenin!', 'Wolfgang Becker'],
      ['Das Leben der Anderen', 'Florian Henckel von Donnersmarck'],
      ['Die fetten Jahre sind vorbei', 'Hans Weingartner'],
      ['Almanya: Willkommen in Deutschland', 'Yasemin Samdereli'],
      ['Sophie Scholl: Die letzten Tage', 'Marc Rothemund'],
      ['Lola rennt', 'Tom Tykwer'],
    ],
  },
  spanish: {
    texts: [
      ['La casa de Bernarda Alba', 'Federico García Lorca'],
      ['Crónica de una muerte anunciada', 'Gabriel García Márquez'],
      ['Como agua para chocolate', 'Laura Esquivel'],
      ['Réquiem por un campesino español', 'Ramón J. Sender'],
      ['La sombra del viento', 'Carlos Ruiz Zafón'],
      ['La casa de los espíritus', 'Isabel Allende'],
      ['Rimas', 'Gustavo Adolfo Bécquer'],
      ['Las bicicletas son para el verano', 'Fernando Fernán-Gómez'],
      ['El otro árbol de Guernica', 'Luis de Castresana'],
      ['El coronel no tiene quien le escriba', 'Gabriel García Márquez'],
    ],
    films: [
      ['El laberinto del fauno', 'Guillermo del Toro'],
      ['Ocho apellidos vascos', 'Emilio Martínez-Lázaro'],
      ['María, llena eres de gracia', 'Joshua Marston'],
      ['Volver', 'Pedro Almodóvar'],
      ['Abel', 'Diego Luna'],
      ['Las 13 rosas', 'Emilio Martínez-Lázaro'],
    ],
  },
};

const EDEXCEL_WORKS: Record<LanguageSubject, Works> = {
  french: {
    texts: [
      ['Boule de Suif et autres contes de guerre', 'Guy de Maupassant'],
      ['La Place', 'Annie Ernaux'],
      ['Le Blé en herbe', 'Colette'],
      ['Le Château de ma mère', 'Marcel Pagnol'],
      ['Le Gone du Chaâba', 'Azouz Begag'],
      ['Les Mains sales', 'Jean-Paul Sartre'],
      ['Les Petits Enfants du siècle', 'Christiane Rochefort'],
      ['Le Tartuffe', 'Molière'],
      ["L'Étranger", 'Albert Camus'],
      ['No et moi', 'Delphine de Vigan'],
      ['Thérèse Desqueyroux', 'François Mauriac'],
      ['Une si longue lettre', 'Mariama Bâ'],
      ['Un sac de billes', 'Joseph Joffo'],
    ],
    films: [
      ['Au revoir les enfants', 'Louis Malle'],
      ['Chocolat', 'Claire Denis'],
      ['Cléo de 5 à 7', 'Agnès Varda'],
      ['Deux jours, une nuit', 'Jean-Pierre and Luc Dardenne'],
      ['Entre les murs', 'Laurent Cantet'],
      ['Intouchables', 'Olivier Nakache and Éric Toledano'],
      ['La Haine', 'Mathieu Kassovitz'],
      ['La Vie en rose', 'Olivier Dahan'],
      ['Le Dernier Métro', 'François Truffaut'],
      ['Les Choristes', 'Christophe Barratier'],
      ['Les 400 coups', 'François Truffaut'],
      ['Un long dimanche de fiançailles', 'Jean-Pierre Jeunet'],
    ],
  },
  german: {
    texts: [
      ['Andorra', 'Max Frisch'],
      ['Der Besuch der alten Dame', 'Friedrich Dürrenmatt'],
      ['Der kaukasische Kreidekreis', 'Bertolt Brecht'],
      ['Der Vorleser', 'Bernhard Schlink'],
      ['Die Entdeckung der Currywurst', 'Uwe Timm'],
      ['Die neuen Leiden des jungen W.', 'Ulrich Plenzdorf'],
      ['Die Verwandlung', 'Franz Kafka'],
      ['Die verlorene Ehre der Katharina Blum', 'Heinrich Böll'],
      ['Ich fühl mich so fifty-fifty', 'Karin König'],
      ['Sansibar oder der letzte Grund', 'Alfred Andersch'],
      ['Sommerhaus, später und andere Erzählungen', 'Judith Hermann'],
      ['Stern ohne Himmel', 'Leonie Ossowski'],
      ['Tonio Kröger', 'Thomas Mann'],
    ],
    films: [
      ['Almanya: Willkommen in Deutschland', 'Yasemin Samdereli'],
      ['Das Leben der Anderen', 'Florian Henckel von Donnersmarck'],
      ['Das Wunder von Bern', 'Sönke Wortmann'],
      ['Der Untergang', 'Oliver Hirschbiegel'],
      ['Der Wald vor lauter Bäumen', 'Maren Ade'],
      ['Die fetten Jahre sind vorbei', 'Hans Weingartner'],
      ['Die Welle', 'Dennis Gansel'],
      ['Good bye, Lenin!', 'Wolfgang Becker'],
      ['Lola rennt', 'Tom Tykwer'],
      ['Nirgendwo in Afrika', 'Caroline Link'],
      ['Rosenstraße', 'Margarethe von Trotta'],
      ['Sophie Scholl: Die letzten Tage', 'Marc Rothemund'],
    ],
  },
  spanish: {
    texts: [
      ['Bodas de sangre', 'Federico García Lorca'],
      ['Como agua para chocolate', 'Laura Esquivel'],
      ['Crónica de una muerte anunciada', 'Gabriel García Márquez'],
      ['Eva Luna', 'Isabel Allende'],
      ['El coronel no tiene quien le escriba', 'Gabriel García Márquez'],
      ['El túnel', 'Ernesto Sábato'],
      ['Ficciones', 'Jorge Luis Borges'],
      ['La casa de Bernarda Alba', 'Federico García Lorca'],
      ['La casa de los espíritus', 'Isabel Allende'],
      ['Modelos de mujer', 'Almudena Grandes'],
      ['Nada', 'Carmen Laforet'],
      ['Primera memoria', 'Ana María Matute'],
      ['Réquiem por un campesino español', 'Ramón J. Sender'],
    ],
    films: [
      ['Diarios de motocicleta', 'Walter Salles'],
      ['El laberinto del fauno', 'Guillermo del Toro'],
      ['La historia oficial', 'Luis Puenzo'],
      ['La lengua de las mariposas', 'José Luis Cuerda'],
      ['La misma luna', 'Patricia Riggen'],
      ['Las 13 rosas', 'Emilio Martínez-Lázaro'],
      ['Machuca', 'Andrés Wood'],
      ['Mar adentro', 'Alejandro Amenábar'],
      ['También la lluvia', 'Icíar Bollaín'],
      ['Todo sobre mi madre', 'Pedro Almodóvar'],
      ['Voces inocentes', 'Luis Mandoki'],
      ['Volver', 'Pedro Almodóvar'],
    ],
  },
};

/** What Pearson's Paper 2 criteria ask an essay on a set work to appreciate. */
export const SET_WORK_ASPECTS = ['Key concepts and issues', 'Characterisation', 'Form and technique', 'Social and cultural setting'];

const textName = ([title, author]: [string, string]) => `${title} (${author})`;
const filmName = ([title, director]: [string, string]) => `${title} (film, ${director})`;

export type LanguageCourse = {
  subject: LanguageSubject;
  board: 'aqa' | 'edexcel';
  level: 'gcse' | 'a-level';
  topics: LanguageTopic[];
  /** A-Level set works as topic names; empty at GCSE. */
  texts: string[];
  films: string[];
};

function course(subject: LanguageSubject, board: 'aqa' | 'edexcel', level: 'gcse' | 'a-level'): LanguageCourse {
  if (level === 'gcse') {
    const themes = board === 'aqa' ? AQA_GCSE_THEMES : EDEXCEL_GCSE_THEMES;
    return { subject, board, level, topics: [...themes, { name: GRAMMAR, subtopics: GCSE_GRAMMAR[subject] }], texts: [], films: [] };
  }
  const works = (board === 'aqa' ? AQA_WORKS : EDEXCEL_WORKS)[subject];
  const texts = works.texts.map(textName);
  const films = works.films.map(filmName);
  return {
    subject,
    board,
    level,
    topics: [
      ...(board === 'aqa' ? AQA_A_LEVEL_THEMES : EDEXCEL_A_LEVEL_THEMES)[subject],
      ...[...texts, ...films].map((name) => ({ name, subtopics: SET_WORK_ASPECTS })),
      { name: GRAMMAR, subtopics: A_LEVEL_GRAMMAR[subject] },
    ],
    texts,
    films,
  };
}

const specName = (board: 'aqa' | 'edexcel', level: 'gcse' | 'a-level', subject: LanguageSubject) =>
  `${board === 'aqa' ? 'AQA' : 'Edexcel'} ${level === 'gcse' ? 'GCSE' : 'A-Level'} ${LANGUAGES[subject]}`;

/** Every language course by its specification name ("AQA GCSE French"). */
export const LANGUAGE_COURSES: Record<string, LanguageCourse> = Object.fromEntries(
  (['aqa', 'edexcel'] as const).flatMap((board) =>
    (['gcse', 'a-level'] as const).flatMap((level) =>
      (Object.keys(LANGUAGES) as LanguageSubject[]).map((subject) => [
        specName(board, level, subject),
        course(subject, board, level),
      ])
    )
  )
);

/** A language course's topic names, in specification order, as majorTopics.ts validates them. */
export const LANGUAGE_TOPICS: Record<string, string[]> = Object.fromEntries(
  Object.entries(LANGUAGE_COURSES).map(([name, c]) => [name, c.topics.map((t) => t.name)])
);

/** A course's theme topics: every topic but its set works and grammar. */
export const languageThemes = (spec: string) =>
  (LANGUAGE_COURSES[spec]?.topics ?? [])
    .map((t) => t.name)
    .filter((name) => name !== GRAMMAR && !LANGUAGE_COURSES[spec].texts.includes(name) && !LANGUAGE_COURSES[spec].films.includes(name));

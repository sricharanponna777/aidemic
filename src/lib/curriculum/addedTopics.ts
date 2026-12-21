/**
 * Option topics the first seed left out, added (never replacing anything) by migration
 * 20261222100000 so that every real option of a course can be chosen in a full mock.
 *
 * Read from each board's specification on 21 December 2026: AQA's HTML specification pages
 * and Pearson's GCSE History specification. majorTopics.ts adds these to the course's list,
 * so validation agrees with the topics table. A name here must not already be seeded: the
 * migration refuses if one is, because its subtopics would then point at a topic that was
 * never inserted.
 */
export const ADDED_TOPICS: Record<string, string[]> = {
  'AQA GCSE History': [
    'Conflict and Tension in the Gulf and Afghanistan, 1990–2009',
    'Elizabethan England, c1568–1603',
    'Restoration England, 1660–1685',
  ],
  'AQA A-Level History': [
    '1A – The Age of the Crusades, c1071–1204',
    '1B – Spain in the Age of Discovery, 1469–1598',
    '1E – Russia in the Age of Absolutism and Enlightenment, 1682–1796',
    '2A – Royal Authority and the Angevin Kings, 1154–1216',
    '2B – The Wars of the Roses, 1450–1499',
    '2C – The Reformation in Europe, c1500–1564',
    '2D – Religious Conflict and the Church in England, c1529–c1570',
    '2E – The English Revolution, 1625–1660',
    '2F – The Sun King: Louis XIV, France and Europe, 1643–1715',
    '2G – The Birth of the USA, 1760–1801',
    '2H – France in Revolution, 1774–1815',
    '2J – America: A Nation Divided, c1845–1877',
    '2L – Italy and Fascism, c1900–1945',
    '2P – The Transformation of China, 1936–1997',
    '2T – The Crisis of Communism: The USSR and the Soviet Empire, 1953–2000',
  ],
  'Edexcel GCSE History': [
    "Spain and the 'New World', c1490–c1555",
    'British America, 1713–83: Empire and Revolution',
  ],
  'AQA GCSE Geography': [
    'Hot deserts',
    'Cold environments',
    'Glacial landscapes in the UK',
    'Food resource management',
    'Water resource management',
    'Energy resource management',
  ],
  'AQA A-Level Geography': ['Hot desert systems and landscapes', 'Glacial systems and landscapes', 'Resource security'],
  'AQA A-Level Physics': ['Medical physics', 'Engineering physics', 'Turning points in physics', 'Electronics'],
  'AQA A-Level Psychology': [
    'Relationships',
    'Gender',
    'Cognition and development',
    'Schizophrenia',
    'Eating behaviour',
    'Stress',
    'Aggression',
    'Forensic psychology',
    'Addiction',
  ],
};

import type { BookDoc } from './model/book';

/**
 * "The Wonderful Wizard of Oz" by L. Frank Baum (1900, public domain), opening of Chapter 1.
 * Ships with hand-written teacher notes, so the full teacher experience works with no AI set up.
 */
export const SAMPLE_BOOK: BookDoc = {
  title: 'The Wonderful Wizard of Oz',
  author: 'L. Frank Baum',
  lang: 'en',
  chapters: [
    {
      title: 'Chapter 1: The Cyclone',
      blocks: [
        { type: 'heading', level: 1, text: 'Chapter 1. The Cyclone' },
        {
          type: 'paragraph',
          text: "Dorothy lived in the midst of the great Kansas prairies, with Uncle Henry, who was a farmer, and Aunt Em, who was the farmer's wife. Their house was small, for the lumber to build it had to be carried by wagon many miles. There were four walls, a floor and a roof, which made one room; and this room contained a rusty looking cookstove, a cupboard for the dishes, a table, three or four chairs, and the beds.",
          notes: {
            vocab: [
              { word: 'midst', meaning: 'middle', say: 'In the midst means in the middle.', mark: 'underline' },
              { word: 'prairies', meaning: 'big flat grasslands', say: 'Prairies are huge, flat lands covered with grass.', emoji: '🌾', mark: 'underline' },
              { word: 'for', meaning: 'because', say: 'Here, "for" means "because". The house was small because wood was hard to bring.', mark: 'circle' },
              { word: 'lumber', meaning: 'wood', say: 'Lumber means wood for building.', emoji: '🪵', mark: 'underline' },
              { word: 'cupboard', meaning: 'shelf with doors', say: 'Cupboard. We say "KUH-berd". The p is silent!', pron: 'KUH-berd', emoji: '🗄️', mark: 'box' },
            ],
            keyIdeas: [{ text: 'A poor, tiny one-room farmhouse', anchor: 'which made one room' }],
            connections: [],
          },
        },
        {
          type: 'paragraph',
          text: 'Uncle Henry and Aunt Em had a big bed in one corner, and Dorothy a little bed in another corner. There was no garret at all, and no cellar—except a small hole dug in the ground, called a cyclone cellar, where the family could go in case one of those great whirlwinds arose, mighty enough to crush any building in its path. It was reached by a trap door in the middle of the floor, from which a ladder led down into the small, dark hole.',
          notes: {
            vocab: [
              { word: 'garret', meaning: 'attic', say: 'A garret is an attic, the room right under the roof.', emoji: '🏠', mark: 'underline' },
              { word: 'dug', meaning: 'past of "dig"', say: 'Dug is the past of dig.', emoji: '⛏️', mark: 'underline' },
              { word: 'cyclone', meaning: 'tornado', say: 'A cyclone is a tornado: a big spinning storm.', emoji: '🌪️', mark: 'circle' },
              { word: 'whirlwinds', meaning: 'spinning winds', say: 'Whirlwinds are winds that spin round and round.', emoji: '🌀', mark: 'underline' },
              { word: 'mighty', meaning: 'strong', say: 'Mighty means very strong.', emoji: '💪', mark: 'underline' },
            ],
            keyIdeas: [],
            connections: [{ from: 'cyclone cellar', to: 'cellar', note: 'a hole to hide from tornadoes' }],
            checkQuestion: 'Why did the family need a cyclone cellar?',
          },
        },
        {
          type: 'paragraph',
          text: 'When Dorothy stood in the doorway and looked around, she could see nothing but the great gray prairie on every side. Not a tree nor a house broke the broad sweep of flat country that reached to the edge of the sky in all directions. The sun had baked the plowed land into a gray mass, with little cracks running through it. Even the grass was not green, for the sun had burned the tops of the long blades until they were the same gray color to be seen everywhere. Once the house had been painted, but the sun blistered the paint and the rains washed it away, and now the house was as dull and gray as everything else.',
          notes: {
            vocab: [
              { word: 'broad sweep', meaning: 'wide open space', say: 'A broad sweep is a wide, open view.', mark: 'underline' },
              { word: 'plowed', meaning: 'dug up for farming', say: 'Plowed land is soil turned over to plant crops.', emoji: '🚜', mark: 'underline' },
              { word: 'blistered', meaning: 'bubbled and peeled', say: 'The hot sun made the paint bubble up and peel.', emoji: '☀️', mark: 'underline' },
              { word: 'dull', meaning: 'not bright', say: 'Dull means not bright and not exciting.', mark: 'underline' },
            ],
            keyIdeas: [{ text: 'Everything is gray: the land, the grass, the house', anchor: 'gray' }],
            connections: [{ from: 'prairie', to: 'prairies', note: 'the same flat grassland as before' }],
          },
        },
        {
          type: 'paragraph',
          text: "When Aunt Em came there to live she was a young, pretty wife. The sun and wind had changed her, too. They had taken the sparkle from her eyes and left them a sober gray; they had taken the red from her cheeks and lips, and they were gray also. She was thin and gaunt, and never smiled now. When Dorothy, who was an orphan, first came to her, Aunt Em had been so startled by the child's laughter that she would scream and press her hand upon her heart whenever Dorothy's merry voice reached her ears; and she still looked at the little girl with wonder that she could find anything to laugh at.",
          notes: {
            vocab: [
              { word: 'sober', meaning: 'serious, sad', say: 'Sober here means serious and without joy.', mark: 'underline' },
              { word: 'gaunt', meaning: 'very thin, tired', say: 'Gaunt means very thin, in a tired, unhealthy way.', mark: 'circle' },
              { word: 'orphan', meaning: 'child with no parents', say: 'An orphan is a child whose parents have died.', mark: 'underline' },
              { word: 'startled', meaning: 'suddenly surprised', say: 'Startled means suddenly surprised or a little scared.', emoji: '😮', mark: 'underline' },
              { word: 'merry', meaning: 'happy', say: 'Merry means happy and cheerful.', emoji: '😄', mark: 'underline' },
            ],
            keyIdeas: [{ text: 'The hard life turned Aunt Em gray and sad too', anchor: 'The sun and wind had changed her' }],
            connections: [{ from: 'sober gray', to: 'gray', note: 'gray = sad, no color, no joy' }],
            checkQuestion: 'How did the prairie change Aunt Em?',
          },
        },
        {
          type: 'paragraph',
          text: 'Uncle Henry never laughed. He worked hard from morning till night and did not know what joy was. He was gray also, from his long beard to his rough boots, and he looked stern and solemn, and rarely spoke.',
          notes: {
            vocab: [
              { word: 'stern', meaning: 'strict, serious', say: 'Stern means strict and serious.', mark: 'underline' },
              { word: 'solemn', meaning: 'very serious', say: 'Solemn means very serious, with no smiling.', mark: 'underline' },
              { word: 'rarely', meaning: 'almost never', say: 'Rarely means almost never.', mark: 'circle' },
            ],
            keyIdeas: [],
            connections: [{ from: 'gray also', to: 'gray', note: 'Uncle Henry is gray like everything' }],
          },
        },
        {
          type: 'paragraph',
          text: 'It was Toto that made Dorothy laugh, and saved her from growing as gray as her other surroundings. Toto was not gray; he was a little black dog, with long silky hair and small black eyes that twinkled merrily on either side of his funny, wee nose. Toto played all day long, and Dorothy played with him, and loved him dearly.',
          notes: {
            vocab: [
              { word: 'surroundings', meaning: 'everything around you', say: 'Your surroundings are all the things around you.', mark: 'underline' },
              { word: 'twinkled', meaning: 'shone, sparkled', say: 'Twinkled means shone and sparkled, like stars.', emoji: '✨', mark: 'underline' },
              { word: 'wee', meaning: 'tiny', say: 'Wee means very small.', emoji: '🐶', mark: 'circle' },
            ],
            keyIdeas: [{ text: 'Toto is the only color and joy in Dorothy’s life', anchor: 'Toto was not gray' }],
            connections: [{ from: 'merrily', to: 'merry', note: 'happy, the opposite of gray' }],
            checkQuestion: 'Why is Toto important to Dorothy?',
          },
        },
        {
          type: 'paragraph',
          text: 'Today, however, they were not playing. Uncle Henry sat upon the doorstep and looked anxiously at the sky, which was even grayer than usual. Dorothy stood in the door with Toto in her arms, and looked at the sky too. Aunt Em was washing the dishes.',
          notes: {
            vocab: [{ word: 'anxiously', meaning: 'worried', say: 'Anxiously means in a worried way.', emoji: '😟', mark: 'circle' }],
            keyIdeas: [{ text: 'Something bad is coming: the sky looks wrong', anchor: 'even grayer than usual' }],
            connections: [],
          },
        },
        {
          type: 'paragraph',
          text: 'From the far north they heard a low wail of the wind, and Uncle Henry and Dorothy could see where the long grass bowed in waves before the coming storm. There now came a sharp whistling in the air from the south, and as they turned their eyes that way they saw ripples in the grass coming from that direction also.',
          notes: {
            vocab: [
              { word: 'wail', meaning: 'long sad cry', say: 'A wail is a long, high, sad sound.', emoji: '🌬️', mark: 'underline' },
              { word: 'bowed', meaning: 'bent down', say: 'The grass bowed, it bent down low in the wind.', mark: 'underline' },
              { word: 'ripples', meaning: 'small waves', say: 'Ripples are small waves.', emoji: '〰️', mark: 'underline' },
            ],
            keyIdeas: [],
            connections: [{ from: 'coming storm', to: 'cyclone', note: 'the cyclone is arriving!' }],
          },
        },
        { type: 'paragraph', text: 'Suddenly Uncle Henry stood up.' },
        {
          type: 'paragraph',
          text: '"There\'s a cyclone coming, Em," he called to his wife. "I\'ll go look after the stock." Then he ran toward the sheds where the cows and horses were kept.',
          notes: {
            vocab: [{ word: 'stock', meaning: 'farm animals', say: 'Here, stock means the farm animals.', emoji: '🐄', mark: 'circle' }],
            keyIdeas: [],
            connections: [{ from: 'cyclone', to: 'cyclone cellar', note: 'now we see why they dug the cellar' }],
          },
        },
        { type: 'paragraph', text: 'Aunt Em dropped her work and came to the door. One glance told her of the danger close at hand.', notes: { vocab: [{ word: 'glance', meaning: 'quick look', say: 'A glance is a very quick look.', emoji: '👀', mark: 'underline' }], keyIdeas: [], connections: [] } },
        {
          type: 'paragraph',
          text: '"Quick, Dorothy!" she screamed. "Run for the cellar!"',
          notes: { vocab: [], keyIdeas: [], connections: [], checkQuestion: 'What do you think will happen to Dorothy and Toto next?' },
        },
      ],
    },
  ],
};

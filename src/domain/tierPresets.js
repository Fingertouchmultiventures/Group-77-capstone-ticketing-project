// Ready-made ticket types an organizer can pick from. A preset only fills the
// form in: the organizer can still change the name, the price and the capacity.
//
// `admits` is how many people ONE ticket lets in. A normal ticket admits 1;
// "Table for 10" is one ticket (one price) that admits 10 guests.
export const TIER_PRESETS = [
  { key: 'regular', name: 'Regular', admits: 1, suggestedNaira: 5000, description: 'Standard entry.' },
  { key: 'common', name: 'Common', admits: 1, suggestedNaira: 4000, description: 'Standard entry (common area).' },
  { key: 'general', name: 'General', admits: 1, suggestedNaira: 5000, description: 'General admission.' },
  { key: 'vip', name: 'VIP', admits: 1, suggestedNaira: 45000, description: 'Priority entry and a reserved lounge.' },
  { key: 'sapphire', name: 'Sapphire', admits: 1, suggestedNaira: 30000, description: 'Premium seating near the stage.' },
  { key: 'emerald', name: 'Emerald', admits: 1, suggestedNaira: 20000, description: 'Upper-tier seating with a good view.' },
  { key: 'table-10', name: 'Table for 10', admits: 10, suggestedNaira: 250000, description: 'A reserved table. One ticket admits 10 guests.' },
  { key: 'table-8', name: 'Table for 8', admits: 8, suggestedNaira: 200000, description: 'A reserved table. One ticket admits 8 guests.' },
  { key: 'table-6', name: 'Table for 6', admits: 6, suggestedNaira: 150000, description: 'A reserved table. One ticket admits 6 guests.' },
  { key: 'table-4', name: 'Table for 4', admits: 4, suggestedNaira: 100000, description: 'A reserved table. One ticket admits 4 guests.' },
  { key: 'table-2', name: 'Table for 2', admits: 2, suggestedNaira: 50000, description: 'A reserved table. One ticket admits 2 guests.' },
];

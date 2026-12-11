import { newId } from './ids';
import { toCents } from './money';
import { Account, Alias, Category, CategoryKind, Rule } from './types';

const TREE: [string, CategoryKind, string[]][] = [
  ['Income', 'income', ['Salary', 'Freelance', 'Investment Returns', 'Business Income', 'Other Income']],
  ['Housing', 'expense', ['Rent/Mortgage', 'Utilities', 'Home Maintenance', 'Home Cleaning', 'Property Tax', 'Home Insurance']],
  ['Transportation', 'expense', ['Fuel/Gas', 'Public Transit', 'Parking', 'Taxi', 'Scooter']],
  ['Food & Dining', 'expense', ['Groceries', 'Restaurants', 'Fast Food', 'Food Delivery']],
  ['Shopping', 'expense', ['Clothes & Shoes', 'Accessories', 'Electronics', 'Home Furniture', 'Home Appliances',
    'Fitness Accessories', 'Gifts', 'Books & Media', 'Other Shopping']],
  ['Entertainment', 'expense', ['General Entertainment', 'Alcohol', 'Streaming Services', 'Subscriptions', 'Gaming',
    'Concerts & Events', 'Hobbies']],
  ['Health & Fitness', 'expense', ['Doctor Visits', 'Pharmacy', 'Physical Therapy', 'Gym Membership', 'Sport Activities',
    'Fitness Supplements']],
  ['Education', 'expense', ['Tuition', 'Books & Supplies', 'Online Courses', 'Training']],
  ['Bills & Services', 'expense', ['Phone', 'Internet', 'Banking Fees', 'Professional Services', 'Other Bills & Services']],
  ['Personal', 'expense', ['Hair & Beauty', 'Personal Care', 'Laundry', 'Documentation', 'Familiar Support', 'Other Personal']],
  ['Travel', 'expense', ['Flights & Transportation', 'Hotels & Accommodation', 'Vacation Activities', 'Purchases']],
  ['Financial Movements', 'expense', ['Emergency Fund', 'Savings', 'Investments', 'Stocks', 'Insurances', 'Cash Withdrawal',
    'Transfer', 'Credit Card Payment', 'Loan Payment', 'Charges & Fees', 'Other Financial Movements', 'Other Debt Payments']],
];

const TRANSFER_CATEGORIES = new Set(['Transfer', 'Credit Card Payment']);

const RULES: [string, string][] = [
  ['vivanda', 'Groceries'], ['tottus', 'Groceries'], ['makro', 'Groceries'], ['oxxo', 'Groceries'], ['tambo', 'Groceries'],
  ['rappi', 'Food Delivery'], ['glovo', 'Food Delivery'],
  ['starbucks', 'Restaurants'], ['proteinfood', 'Restaurants'],
  ['directvgo', 'Streaming Services'], ['netflix', 'Streaming Services'], ['disneyplus', 'Streaming Services'],
  ['hbomax', 'Streaming Services'], ['spotify', 'Streaming Services'],
  ['blizzard', 'Gaming'], ['steam', 'Gaming'], ['dota', 'Gaming'],
  ['googleone', 'Subscriptions'],
  ['smartfit', 'Gym Membership'], ['labnutrition', 'Fitness Supplements'], ['nutripoint', 'Fitness Supplements'],
  ['nuby0000', 'Utilities'],
  ['latam', 'Flights & Transportation'], ['airbnb', 'Hotels & Accommodation'],
  ['apparka', 'Parking'], ['parking', 'Parking'],
  ['uber', 'Taxi'], ['cabify', 'Taxi'],
  ['rimacrec', 'Insurances'], ['pacifico', 'Insurances'],
  ['pago bca internet', 'Credit Card Payment'], ['pago banca movil', 'Credit Card Payment'],
  ['pago visa', 'Credit Card Payment'], ['pag.t.prop.visa', 'Credit Card Payment'],
  ['pag.dir.t.prop.vis', 'Credit Card Payment'],
  ['tran.ctas.prop', 'Transfer'],
  ['pase cuotas', 'Other Financial Movements'],
];

export interface SeedData {
  accounts: Account[];
  categories: Category[];
  rules: Rule[];
  aliases: Alias[];
}

const account = (name: string, kind: Account['kind'], currency: Account['currency'] = 'PEN'): Account => ({
  id: newId(), name, kind, currency, fileNamePatterns: [name],
  ...(kind === 'card' ? { closingDay: 10, paymentDay: 5, creditLimit: toCents(80000) } : {}),
});

/** Starting data of an empty installation. */
export function seedData(): SeedData {
  const categories: Category[] = [];
  const byName = new Map<string, string>();
  for (const [name, kind, children] of TREE) {
    const parent: Category = { id: newId(), name, parentId: null, kind };
    categories.push(parent);
    for (const child of children) {
      const category: Category = {
        id: newId(), name: child, parentId: parent.id,
        kind: TRANSFER_CATEGORIES.has(child) ? 'transfer' : kind,
      };
      categories.push(category);
      byName.set(child, category.id);
    }
  }

  return {
    accounts: [
      account('VISA Infinite Sapphire', 'card'),
      account('Tarjeta Debito', 'bank'),
      account('Sueldo BCP', 'bank'),
      account('Ahorro Dólares', 'bank', 'USD'),
      account('CTS Soles', 'bank'),
    ].map((seeded, order) => ({ ...seeded, order })),
    categories,
    rules: RULES.map(([text, category], i) => ({
      id: newId(), text, matchType: 'contains', categoryId: byName.get(category)!, priority: (i + 1) * 10,
    })),
    aliases: [{ id: newId(), name: 'LATAM Airlines', strings: ['LP LATAM XP LIMA', 'LATAM AIR LIMA PE'] }],
  };
}

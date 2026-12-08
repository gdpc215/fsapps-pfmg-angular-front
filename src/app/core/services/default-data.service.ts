import { Injectable } from '@angular/core';
import { CreditCard } from '../models/credit-card.model';
import { DebitAccount } from '../models/debit-account.model';
import { Category, Subcategory } from '../models/category.model';
import { CategoryRule, MatchType } from '../models/category-rule.model';
import { DuplicationCollection } from '../models/duplication-collection.model';
import { StorageService } from './storage.service';
import { STORAGE_KEYS } from './storage-keys';

/**
 * Seeds a brand-new (empty) installation with a starter set of accounts,
 * categories/subcategories, auto-categorization rules, and duplicate-detection
 * collections. There is no Currency entity in this app: TransactionCurrency
 * ('PEN' | 'USD') is a plain field on Transaction, and PEN/USD conversion is
 * captured per import via ImportBatch.decUsdExchangeRate.
 */
@Injectable({ providedIn: 'root' })
export class DefaultDataService {

  constructor(private storage: StorageService) {}

  seedAll(): void {
    this.seedDefaultAccounts();
    const subcategories = this.seedDefaultCategories();
    this.seedDefaultCategoryRules(subcategories);
    this.seedDefaultDuplicationCollections();
  }

  /** Wipes every entity collection (accounts, transactions, categories, etc.) and reseeds the defaults. */
  resetToDefaults(): void {
    Object.values(STORAGE_KEYS).forEach(key => this.storage.clear(key));
    this.seedAll();
  }

  seedDefaultAccounts(): { creditCard: CreditCard; penAccount: DebitAccount; usdAccount: DebitAccount } {
    const creditCard = this.storage.save<CreditCard>(STORAGE_KEYS.CREDIT_CARDS, {
      strName: 'Credit Card',
      intClosingDay: 15,
      intPaymentDay: 5,
    } as CreditCard);

    const penAccount = this.storage.save<DebitAccount>(STORAGE_KEYS.DEBIT_ACCOUNTS, {
      strName: 'PEN Debit Account',
    } as DebitAccount);

    const usdAccount = this.storage.save<DebitAccount>(STORAGE_KEYS.DEBIT_ACCOUNTS, {
      strName: 'USD Debit Account',
    } as DebitAccount);

    return { creditCard, penAccount, usdAccount };
  }

  /** Returns the created subcategories keyed by name, for use by seedDefaultCategoryRules. */
  seedDefaultCategories(): Map<string, Subcategory> {
    const subcategories = new Map<string, Subcategory>();

    const addCategory = (strName: string): Category =>
      this.storage.save<Category>(STORAGE_KEYS.CATEGORIES, { strName } as Category);

    const addSubcategory = (categoryId: string, strName: string): void => {
      const sub = this.storage.save<Subcategory>(STORAGE_KEYS.SUBCATEGORIES, { categoryId, strName } as Subcategory);
      subcategories.set(strName, sub);
    };

    // Income
    const income = addCategory('Income');
    ['Salary', 'Freelance', 'Investment Returns', 'Business Income', 'Other Income']
      .forEach(n => addSubcategory(income.id, n));

    // Housing
    const housing = addCategory('Housing');
    ['Rent/Mortgage', 'Utilities', 'Home Maintenance', 'Home Cleaning', 'Property Tax', 'Home Insurance']
      .forEach(n => addSubcategory(housing.id, n));

    // Transportation
    const transportation = addCategory('Transportation');
    ['Fuel/Gas', 'Public Transit', 'Parking', 'Taxi', 'Scooter']
      .forEach(n => addSubcategory(transportation.id, n));

    // Food & Dining
    const food = addCategory('Food & Dining');
    ['Groceries', 'Restaurants', 'Fast Food', 'Food Delivery']
      .forEach(n => addSubcategory(food.id, n));

    // Shopping
    const shopping = addCategory('Shopping');
    ['Clothes & Shoes', 'Accessories', 'Electronics', 'Home Furniture', 'Home Appliances',
      'Fitness Accessories', 'Gifts', 'Books & Media', 'Other Shopping']
      .forEach(n => addSubcategory(shopping.id, n));

    // Entertainment
    const entertainment = addCategory('Entertainment');
    ['General Entertainment', 'Alcohol', 'Streaming Services', 'Subscriptions', 'Gaming',
      'Concerts & Events', 'Hobbies']
      .forEach(n => addSubcategory(entertainment.id, n));

    // Health & Fitness
    const health = addCategory('Health & Fitness');
    ['Doctor Visits', 'Pharmacy', 'Physical Therapy', 'Gym Membership', 'Sport Activities', 'Fitness Supplements']
      .forEach(n => addSubcategory(health.id, n));

    // Education
    const education = addCategory('Education');
    ['Tuition', 'Books & Supplies', 'Online Courses', 'Training']
      .forEach(n => addSubcategory(education.id, n));

    // Bills & Services
    const bills = addCategory('Bills & Services');
    ['Phone', 'Internet', 'Banking Fees', 'Professional Services', 'Other Bills & Services']
      .forEach(n => addSubcategory(bills.id, n));

    // Personal
    const personal = addCategory('Personal');
    ['Hair & Beauty', 'Personal Care', 'Laundry', 'Documentation', 'Familiar Support', 'Other Personal']
      .forEach(n => addSubcategory(personal.id, n));

    // Travel
    const travel = addCategory('Travel');
    ['Flights & Transportation', 'Hotels & Accommodation', 'Vacation Activities', 'Purchases']
      .forEach(n => addSubcategory(travel.id, n));

    // Financial Movements
    const finances = addCategory('Financial Movements');
    ['Emergency Fund', 'Savings', 'Investments', 'Stocks', 'Insurances', 'Cash Withdrawal', 'Transfer',
      'Credit Card Payment', 'Loan Payment', 'Charges & Fees', 'Other Financial Movements', 'Other Debt Payments']
      .forEach(n => addSubcategory(finances.id, n));

    // Miscellaneous (category with no subcategories)
    addCategory('Uncategorized');

    return subcategories;
  }

  /**
   * Default auto-categorization rules matching a description substring to a subcategory.
   * Pass the map returned by seedDefaultCategories() (or CategoryService.getSubcategories()
   * re-keyed by name) so rules can be wired to the actual generated subcategory ids.
   */
  seedDefaultCategoryRules(subcategories: Map<string, Subcategory>): CategoryRule[] {
    const rulesToCreate: { pattern: string; subcategoryName: string }[] = [
      { pattern: 'vivanda', subcategoryName: 'Groceries' },
      { pattern: 'tottus', subcategoryName: 'Groceries' },
      { pattern: 'makro', subcategoryName: 'Groceries' },
      { pattern: 'oxxo', subcategoryName: 'Groceries' },
      { pattern: 'tambo', subcategoryName: 'Groceries' },

      { pattern: 'rappi', subcategoryName: 'Food Delivery' },
      { pattern: 'glovo', subcategoryName: 'Food Delivery' },

      { pattern: 'starbucks', subcategoryName: 'Restaurants' },
      { pattern: 'proteinfood', subcategoryName: 'Restaurants' },

      { pattern: 'directvgo', subcategoryName: 'Streaming Services' },
      { pattern: 'netflix', subcategoryName: 'Streaming Services' },
      { pattern: 'disneyplus', subcategoryName: 'Streaming Services' },
      { pattern: 'hbomax', subcategoryName: 'Streaming Services' },
      { pattern: 'spotify', subcategoryName: 'Streaming Services' },

      { pattern: 'blizzard', subcategoryName: 'Gaming' },
      { pattern: 'steam', subcategoryName: 'Gaming' },
      { pattern: 'dota', subcategoryName: 'Gaming' },

      { pattern: 'googleone', subcategoryName: 'Subscriptions' },

      { pattern: 'smartfit', subcategoryName: 'Gym Membership' },
      { pattern: 'labnutrition', subcategoryName: 'Fitness Supplements' },
      { pattern: 'nutripoint', subcategoryName: 'Fitness Supplements' },

      { pattern: 'nuby0000', subcategoryName: 'Utilities' },

      { pattern: 'latam', subcategoryName: 'Flights & Transportation' },
      { pattern: 'airbnb', subcategoryName: 'Hotels & Accommodation' },

      { pattern: 'apparka', subcategoryName: 'Parking' },
      { pattern: 'parking', subcategoryName: 'Parking' },

      { pattern: 'uber', subcategoryName: 'Taxi' },
      { pattern: 'cabify', subcategoryName: 'Taxi' },

      { pattern: 'rimacrec', subcategoryName: 'Insurances' },
      { pattern: 'pacifico', subcategoryName: 'Insurances' },

      { pattern: 'pago bca internet', subcategoryName: 'Credit Card Payment' },
      { pattern: 'pago banca movil', subcategoryName: 'Credit Card Payment' },
      { pattern: 'pase cuotas', subcategoryName: 'Other Financial Movements' },
    ];

    const created: CategoryRule[] = [];
    let intPriority = 1;
    const matchType: MatchType = 'CONTAINS';

    for (const { pattern, subcategoryName } of rulesToCreate) {
      const subcategoryId = subcategories.get(subcategoryName)?.id;
      if (!subcategoryId) continue;

      created.push(this.storage.save<CategoryRule>(STORAGE_KEYS.CATEGORY_RULES, {
        subcategoryId,
        strMatchString: pattern,
        strMatchType: matchType,
        intPriority: intPriority++,
      } as CategoryRule));
    }

    return created;
  }

  /** Default groups of equivalent descriptions used for potential-duplicate detection. */
  seedDefaultDuplicationCollections(): DuplicationCollection[] {
    const collectionsToCreate: { strName: string; strings: string[] }[] = [
      { strName: 'LATAM Airlines', strings: ['LP LATAM XP LIMA', 'LATAM AIR LIMA PE'] },
    ];

    return collectionsToCreate.map(col =>
      this.storage.save<DuplicationCollection>(STORAGE_KEYS.DUPLICATION_COLLECTIONS, col as DuplicationCollection)
    );
  }
}

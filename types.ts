import type { TripScope } from './services/tripScope';


// Type-only, so nothing is imported at runtime and no cycle is created.
import type { ParsedRental } from './services/rentalIntake';
import type { BriefTransport, TripPlanBrief } from './services/tripPlanBrief';

export type Phase = 'pre' | 'during' | 'post' | 'summary';

export enum Category {
  FLIGHT = '機票',
  ACCOMMODATION = '住宿',
  VISA = '簽證', // New Category
  INSURANCE = '保險',
  SIM_WIFI = 'SIM卡/網卡',
  TRANSPORT_AIRPORT = '機場接送',
  SHOPPING_PRE = '行前採買',
  EXCHANGE = '換匯',
  SHOPPING = '購物',
  FOOD = '餐飲',
  SOUVENIR = '伴手禮/紀念品',
  TRANSPORT = '交通',
  TICKET = '票券',
  
  // New Category for Help Buy
  HELP_BUY = '朋友代買',

  // New Categories for Airport/Post-Trip
  COSMETICS = '美妝保養',
  ELECTRONICS = '3C家電',
  FASHION = '服飾鞋包',
  ACCESSORIES = '飾品配件',
  TRANSPORT_POST = '回國交通',
  
  OTHER = '其他'
}

export enum PaymentMethod {
  CREDIT_CARD = '信用卡',
  CASH_TWD = '台幣現金',
  CASH_FOREIGN = '外幣現金',
  IC_CARD = '交通卡'
}

export type SplitMethod = 'EQUAL' | 'PERCENT' | 'EXACT';

export interface Companion {
  id: string;
  name: string;
  /**
   * The account this seat belongs to, once an invite has been claimed.
   *
   * It had nowhere to live. The server knew the seat was linked, the local
   * roster could only hold a name, and every screen that asked "which of these
   * people is using this device" therefore answered "the owner" — on both
   * phones. The same gap sent the stale roster back and unlinked the seat
   * server-side on the next push.
   */
  userId?: string;
  /** 'member' once an account holds the seat; 'guest' is a name on a list. */
  type?: 'member' | 'guest';
}

export interface TripMember {
  id: string;
  name: string;
  userId?: string;
  type: 'owner' | 'member' | 'guest';
}

export interface ShoppingItem {
  id: string;
  name: string;
  isPurchased: boolean;
  phase: Phase;
  estimatedAmount?: number; // New: For storing AI fetched costs (e.g. Visa fee)
  estimatedCurrency?: string; // New: For storing AI fetched currency
  description?: string;
  timingText?: string;
  source?: {
    title: string;
    url: string;
    publisher?: string;
  };
  /**
   * How badly it is wanted. 「必買 / 想買」.
   *
   * Absent means nobody said, which is most of a list. Never defaulted to
   * 必買: a 想買 that reads as 必買 is a shop somebody makes a detour for.
   */
  priority?: 'must' | 'want';
  /** 美妝保養 / 服飾 / 伴手禮 — the traveller's own grouping, not a fixed set. */
  category?: string;
  /** Where to buy it: 「松本清 / 其他藥妝」, 「機場 / 車站」. */
  shop?: string;
  /** How many. Absent is one; this is a shopping list, not a warehouse. */
  quantity?: number;
  /**
   * The picture this row came from, as a small data URL.
   *
   * 「要找圖片」 — and the only picture of a thing somebody wants to buy that
   * this app can honestly show is the screenshot they uploaded of it. A stock
   * photo of SK-II found on the web is not their shopping list.
   *
   * Kept deliberately small （see `SHOPPING_THUMB`）: this lives in the trip
   * draft in localStorage, which a full device has already proven is not free.
   */
  photo?: string;
  /**
   * Where `photo` came from, when it was not the traveller's own screenshot.
   *
   * 「在網路上抓圖也很有幫助」 — so a row can say where its picture is from. A
   * product shot nobody can place is trusted because it looks like a product
   * shot; one with a page behind it can be recognised as wrong.
   */
  photoSource?: string;
  /**
   * Product pages the traveller named, when the search cannot find them.
   *
   * 「這兩個我隨便搜都知道價格」 — about two CHANEL rows. Chanel's own site
   * publishes no price at all, not even one written for a person, and every
   * Japanese page a search returns is a department store's brand index.
   * Nothing about searching better reaches it, and he can produce the right
   * page in thirty seconds.
   *
   * So the row may carry one page per country, and the lookup reads those
   * instead of searching. Not a defeat: some products are not worth a
   * program guessing at, and a page a person chose is a better answer than
   * any ranking.
   *
   * Keyed by ISO country code: 「JP」, 「TW」.
   */
  priceUrls?: Record<string, string>;
  sourceType?: 'travel_rules';
  travelRuleActionType?: EntryActionType;
  travelRuleNecessity?: EntryNecessity;
}

/**
 * How widely something is shared.
 *
 * Three states, because the share sheet offers three: 公開 is listed on a
 * profile and readable by anyone, 僅連結 is readable by whoever holds the
 * token and listed nowhere, and 私人 is readable by nobody but its owner.
 *
 * Deliberately not reusing `CommunityPost.visibility`, which is
 * `public | friends` and is neither read nor written by any client code —
 * aligning the two is its own ticket and would quietly change what an
 * existing post means.
 */
export type ShareVisibility = 'public' | 'link' | 'private';

/**
 * 收藏集 — a list somebody named, as opposed to a bucket the app computed.
 *
 * 「東京咖啡地圖」, 「大阪美食口袋名單」. Saved places are grouped by country and
 * city elsewhere in this app, and that key is a trimmed string: rename a
 * city, spell it differently, and the group is a different group. A list
 * somebody shares has to survive being renamed, so it has an identity.
 *
 * Private until published. `publishedAt` absent means nobody but the owner
 * has ever been able to read it, whatever `visibility` says.
 */
export interface SavedCollection {
  id: string;
  ownerId: string;
  title: string;
  description?: string;
  coverUrl?: string;
  country: string;
  city: string;
  visibility: ShareVisibility;
  /**
   * The 公開內容 switches, stored because they are a decision and not a
   * default. Third-party notes are never published whatever these say —
   * 「我撰寫的心得筆記」 is the creator's own words and nobody else's.
   */
  sharesOwnNotes: boolean;
  sharesPhotos: boolean;
  sharesPlaceDetails: boolean;
  /** Only a 僅連結 collection has one; absent means there is no link to leak. */
  shareToken?: string;
  publishedAt?: string;
  revokedAt?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * One place inside a collection, as a snapshot.
 *
 * A snapshot rather than a pointer into the owner's own saved places: the
 * device-wide 收藏 lives only in localStorage, and a recipient's copy must
 * not change when the creator edits theirs.
 */
export interface SavedCollectionItem {
  id: string;
  collectionId: string;
  position: number;
  placeId?: string;
  placeName: string;
  formattedAddress?: string;
  latitude?: number;
  longitude?: number;
  placePhotoUrl?: string;
  category?: PlaceCategory;
  country: string;
  city: string;
  district?: string;
  /** Only the owner's own notes. A third party's words are theirs to publish. */
  notes: SavedExperienceNote[];
  /**
   * Lineage, kept even when this collection is itself a re-share.
   *
   * A curator may share a place somebody else found, and the latest sharer's
   * identity must never overwrite the original author's.
   */
  sourceCreatorId?: string;
  sourceCollectionId?: string;
  sourceInspirationId?: string;
}

export type ExpenseDisputeStatus = 'open' | 'resolved' | 'withdrawn';

/**
 * The fields a member may propose changing on someone else's expense.
 *
 * Deliberately the split-related ones: the money and who it is shared with.
 * Title, date and category are not disputes about the ledger, and letting a
 * proposal rewrite them would turn approval into a blind signature.
 */
export type ExpenseProposalFields = Pick<
  Expense,
  | 'amount'
  | 'payerId'
  | 'payerAllocations'
  | 'beneficiaries'
  | 'splitMethod'
  | 'splitAllocations'
>;

export interface ExpenseProposal {
  /** Only the fields that actually differ from the record. */
  changes: Partial<ExpenseProposalFields>;
  /**
   * The same fields as they stood when the proposal was written. If the record
   * has moved on since, the proposal is stale and must not be applied blindly —
   * and this is also what the before/after comparison is drawn from.
   */
  basedOn: Partial<ExpenseProposalFields>;
}

/**
 * A question raised about someone else's expense.
 *
 * Members who are affected by a record but did not create it cannot edit or
 * delete it. A dispute is the outlet that replaces those actions: it changes
 * nothing about the money, it just attaches a question to the record so the
 * creator can answer or correct it themselves.
 */
export interface ExpenseDispute {
  id: string;
  /** TripMember who raised the question. */
  raisedByMemberId: string;
  /** What they are asking. */
  message: string;
  /**
   * An optional correction the raiser is proposing. A question plus the exact
   * change the creator can accept in one tap, instead of a conversation that
   * ends with the creator retyping it themselves.
   */
  proposal?: ExpenseProposal;
  status: ExpenseDisputeStatus;
  createdAt: string;
  /** Reply from the creator (or trip owner) when the question is closed. */
  response?: string;
  respondedByMemberId?: string;
  resolvedAt?: string;
  /**
   * Set when a proposal was approved and written onto the expense. Marks the
   * one case that can be undone: a plain reply changed nothing, so there is
   * nothing to take back.
   */
  appliedAt?: string;
}

/**
 * One line off a photographed receipt, in both languages.
 *
 * 「記帳部分新增可以讓用戶直接拍照上傳收據，幫用戶條列商品項目並翻譯用戶使用的語言」.
 * The ledger kept a total and a shop name, so 107,000 원 at a Busan pharmacy
 * was unreadable a week later — at the refund counter, in the settlement, or
 * when deciding whether that purchase was goods at all.
 *
 * The printed name is kept beside the translation, never replaced by it: the
 * original is what is on the paper in the traveller's hand.
 */
export interface ReceiptItem {
  name: string;
  translatedName?: string;
  quantity?: number;
  /** Line total in the receipt's currency; negative on a discount line. */
  amount?: number;
}

export interface Expense {
  id: string;
  description: string;
  amount: number;
  currency: string;
  exchangeRate: number; // Rate to TWD
  /**
   * Which day `exchangeRate` is the rate for.
   *
   * 「10/3的 有辦法讓匯率 就用10/3的嗎」. The rate used to come from whenever the
   * entry happened to be written, so the same 18,000 KRW was worth 408 TWD in
   * the list and 432 in the form. Recording the day makes the two comparable,
   * and marks which bills were converted at a rate that was never theirs.
   *
   * Absent on anything recorded before this existed: unknown, not today.
   */
  exchangeRateDate?: string;
  handlingFee?: number; // Fee in TWD (mostly for exchange)
  twdAmount: number;
  category: Category;
  paymentMethod: PaymentMethod;
  phase: Phase;
  date: string;
  /**
   * The TripMember who entered this expense into the ledger. Ownership for
   * edit/delete permission is decided by this field alone — never by payerId,
   * which only records who paid. Optional because expenses written before
   * this field existed carry no creator; see getExpenseCreatorMemberId().
   */
  createdByMemberId?: string;
  payerId: string; // 'me' or companion ID
  payerAllocations?: Record<string, number>; // Actual TWD paid by each TripMember
  beneficiaries: string[]; // List of IDs including 'me' (Used for EQUAL split)
  splitMethod: SplitMethod;
  splitAllocations: Record<string, number>; // Map userID -> TWD Amount (Used for EXACT/PERCENT)
  /** Questions raised by affected members who may not edit this record. */
  disputes?: ExpenseDispute[];
  /**
   * Bills this one has been declared a different purchase from.
   *
   * 「這以前已經被詢問過一次」. Two 2,000 KRW records on the same day look alike to
   * the duplicate check and are a coffee and a packet of stomach medicine. The
   * question is fair to ask once; asking it again every time the trip is opened
   * makes the answer worthless, and invites the tap that merges them by
   * accident.
   *
   * Written on both sides so the pair is settled from either direction.
   */
  notDuplicateOf?: string[];
  needsReview?: boolean; // New field to flag uncertain AI results
  linkedShoppingItemId?: string; // New: To track which shopping item created this expense
  /**
   * Receipts photographed for this expense, downscaled in the browser.
   *
   * 「帳目中可以新增照片 剛點擊沒有反應」 — the button existed, disabled, titled
   * 照片功能尚未開放. A receipt is the evidence behind a split that two people
   * settle from, and it is worth keeping where the number is.
   */
  receiptPhotos?: string[];
  /**
   * The refund was taken off at the till, so there is nothing to claim later.
   *
   * 「退稅有些店家是直接可以在購物結帳時扣除，所以要讓我每筆都點選已經扣除」. Korea
   * calls this 즉시환급 — under certain limits the shop deducts the tax on the
   * spot and the traveller walks out with it already settled. Counting those
   * purchases again in the airport estimate inflates a number somebody is about
   * to queue for.
   *
   * Absent means not deducted, which is the common case and the safe default:
   * an unmarked purchase is still worth taking to the counter.
   */
  /**
   * Whatever the traveller wanted to remember about this bill.
   *
   * 「這個欄位不能輸入」. The box was on the form, labelled 備註（選填）, and
   * `disabled` with nothing behind it — so 「這筆是跟 Gina 平分的那頓」 or 「收據在
   * 背包側袋」 had nowhere to go at the moment somebody wanted to write it.
   *
   * Separate from `description`, which names the purchase and is what every
   * list shows. This is the sentence that explains it.
   */
  note?: string;
  /**
   * What the traveller thought of the place, one to five.
   *
   * 「在記帳的帳目中希望就能順便給星等評分（但這是選填）」 — asked at the one
   * moment somebody reliably opens this app about a place they have just
   * been to. Anywhere else it is a second errand nobody runs.
   *
   * Absent is a real answer, and the common one: most bills are a train
   * ticket or a konbini and have nothing to say. Undefined is 「not rated」
   * and is never shown as zero stars.
   */
  rating?: number;
  /** The receipt's own lines, when one was photographed. */
  receiptItems?: ReceiptItem[];
  /**
   * The shop as printed on the receipt, in its own script.
   *
   * 「會代入但不會翻譯」 — the title is translated so the ledger can be read at a
   * glance, which leaves nothing matching the paper or the card statement.
   * Both, then: 廣安里 大橋麥麵 as the name, 광안리 대교밀면 underneath it.
   */
  merchant?: string;
  /**
   * Where the shop is, as printed on the receipt.
   *
   * 「收據上如果有地址 我希望帳上可以記錄地址，因為未來有一個功能會希望用戶願意分享
   * 帳本給其他用戶參考，能有實際經驗。地址更能協助大數據分析」.
   *
   * A shop's address, not a person's: this is the same information printed on
   * a receipt anyone could be handed. Kept as printed rather than geocoded —
   * the characters on the paper are the fact, and a lookup can be run over
   * them later without having guessed at the time.
   */
  merchantAddress?: string;
  /**
   * The shop as a place, rather than as a line of text.
   *
   * 「地址更能協助大數據分析」. A printed address is enough to read and useless to
   * count with — the same branch prints differently on every receipt — so the
   * aggregation this is for needs an id two receipts can agree on.
   *
   * Only ever set when the place service returned an address bearing the same
   * street number the receipt printed. Absent means nobody could pin the shop
   * down, which is an honest record; a confidently wrong coordinate would not
   * look missing and so would never be checked.
   */
  merchantPlaceId?: string;
  merchantLatitude?: number;
  merchantLongitude?: number;
  taxRefundedAtPurchase?: boolean;
  /**
   * This purchase cannot be refunded at all.
   *
   * 「要加一個按鈕：不可退稅」. Plenty of what gets bought on a trip is outside the
   * scheme however much it cost: the shop is not tax-free registered, it is food
   * eaten there, a service, a ticket. The rule only knows a threshold and a
   * rate, so it counts those in and quietly inflates the figure the traveller is
   * about to queue for.
   *
   * Distinct from `taxRefundedAtPurchase`, which means the refund already
   * happened. This one means there is no refund to have — so it is excluded
   * from the estimate and never used to infer a rate, because it is not a
   * measurement of anything.
   */
  taxRefundIneligible?: boolean;
  /**
   * The refund actually received, in the refund rule's currency.
   *
   * 「如果按下去 可以輸入正確退稅金額」. An estimate is the app's arithmetic; this
   * is what the till or the counter actually handed back. Where it exists it
   * replaces the estimate for that purchase outright — a fact does not get
   * averaged with a guess.
   *
   * Absent means unknown, which is not the same as zero: a traveller who did
   * not note the figure still refunded the purchase.
   */
  taxRefundActual?: number;
  /**
   * Where that refund happened. The two are different schemes with different
   * fee tables, so an observation from one says nothing about the other.
   */
  taxRefundChannel?: 'at_till' | 'airport';
}

/**
 * The settlement result captured at the moment a batch was marked settled.
 * Stored so a historical batch renders exactly what was agreed then, instead of
 * being recomputed by a later version of the calculator. Optional and additive:
 * batches settled before this existed simply carry no frozen result.
 */
export interface FrozenSettlementResult {
  /** Net balance per member id, as computed when the batch was settled. */
  balances: Record<string, number>;
  /** Batch expense total at settlement time. */
  total: number;
  /** When the freeze was taken, so historical results stay auditable. */
  computedAt: string;
}

export interface SettlementBatch {
  id: string;
  tripId: string;
  title: string;
  expenseIds: string[];
  memberIds: string[];
  /**
   * Marks `memberIds` as settlement TARGETS (counterparties, owner excluded),
   * written by the current target-selection flow.
   *
   * Absent on every historical batch, where `memberIds` held the whole roster.
   * Absence therefore means legacy, and legacy batches keep whole-expense
   * settlement semantics. Never inferred from owner presence or createdAt.
   */
  memberIdsKind?: 'targets';
  startDate?: string;
  endDate?: string;
  status: 'open' | 'settled';
  createdAt: string;
  settledAt?: string;
  /** Present only on batches settled after freezing was introduced. */
  frozenResult?: FrozenSettlementResult;
}

export interface TaxRule {
  country: string;
  currency: string;
  minSpend: number; // Minimum spend in foreign currency
  refundRate: number; // e.g., 0.10 for 10%
  notes: string;
}

export type TaxRefundThresholdScope = 'per_transaction' | 'per_receipt' | 'same_day_same_merchant' | 'same_merchant' | 'unknown';
export type TaxRefundRefundMethod = { type: 'rate'; rate: number } | { type: 'not_calculable' };
export interface TaxRefundNumericRule {
  currency: string;
  minSpend: number;
  thresholdScope: TaxRefundThresholdScope;
  refundMethod: TaxRefundRefundMethod;
  eligibleCategories?: string[];
  excludedCategories?: string[];
}

export interface TravelRules {
  context?: { tripId?: string; destination?: string; passportCountryCode?: string; residenceCountryCode?: string; residenceStatus?: 'known' | 'unknown'; startDate?: string; endDate?: string };
  entry?: { guidance?: string; summary?: string; actionableItems?: EntryActionableItem[]; sources?: TravelRuleSource[]; fetchedAt?: string };
  taxRefund?: { guidance?: string; summary?: string; merchantRequirements?: string[]; documentRequirements?: string[]; processNotes?: string[]; numericRule?: TaxRefundNumericRule; numericRuleSource?: 'grounded' | 'model_knowledge'; sources?: TravelRuleSource[]; fetchedAt?: string; numericCalculationAvailable?: boolean; disclaimer?: string };
  destination?: string;
  passportCountryCode?: string;
  residenceStatus?: 'unknown';
  generatedAt?: string;
  source?: 'AI_PREPARATION';
  researchMode?: 'grounded' | 'model_knowledge';
  disclaimer?: string;
}

export type TravelRuleTaskState = Record<string, { completed: boolean }>;

export interface TravelRuleSource {
  title: string;
  url: string;
  publisher?: string;
}

/**
 * Whether a formality is compulsory or merely a good idea.
 *
 * 「入境規定 必要的只有我的打勾項」 — K-ETA, Q-Code, the customs form and the
 * arrival card were listed as one flat run of chores, and only the last was
 * actually required of them. A checklist that cannot say which is which makes
 * the traveller rank it themselves, two days before flying.
 */
export type EntryNecessity = 'required' | 'recommended' | 'optional';

export interface EntryActionableItem {
  actionType: EntryActionType;
  necessity?: EntryNecessity;
  title: string;
  /**
   * The rule as 2 to 4 short points, one fact each.
   *
   * 「這些資訊不能用條列式 1.2.3 重點說明就好嗎」 — the paragraph below asked one
   * field to carry the rule, how it interacts with the others, which official
   * system handles it and when it opens, and the model wrote prose.
   */
  points?: string[];
  /** The older single paragraph; still rendered for rules researched before points. */
  description?: string;
  timingText?: string;
  source?: {
    title: string;
    url: string;
    publisher?: string;
  };
}

export type EntryActionType =
  | 'visa_or_eta'
  | 'passport_validity'
  | 'health_declaration'
  | 'customs_declaration'
  | 'arrival_form'
  | 'required_documents'
  | 'onward_travel'
  | 'other';

export interface VisaInfo {
  destination: string;
  origin: string;
  requirement: 'VISA_FREE' | 'E_VISA' | 'VISA_REQUIRED' | 'UNKNOWN';
  visaName: string; // e.g. "ESTA", "K-ETA", "落地簽"
  visaLink?: string;
  entryFormName?: string; // e.g. "Visit Japan Web", "SG Arrival Card"
  entryFormLink?: string;
  feeAmount: number;
  feeCurrency: string;
  notes: string;
}

export interface Trip {
  id: string;
  ownerId?: string;
  name: string;
  destination?: string;
  destinationCountry?: string;
  destinationAddress?: string;
  destinationLatitude?: number;
  destinationLongitude?: number;
  destinationPlaceId?: string;
  startDate: string;
  endDate: string;
  currency?: string;
  budget?: number;
  totalCost: number;
  expenses: Expense[];
  companions: Companion[];
  settlementBatches?: SettlementBatch[];
  shoppingList: ShoppingItem[];
  itinerary?: ItineraryItem[];
  /**
   * What the traveller answered on 告訴我你的旅行計畫, and the car hire read off
   * its confirmation — kept after the trip ends because 已完成 means the trip is
   * finished, not thinned out. Both existed on the working copy only, so a
   * finished trip used to forget how it was planned.
   */
  planBrief?: TripPlanBrief;
  carRentals?: ParsedRental[];
  travelCountry?: string;
  /**
   * Whether this trip stays inside the traveller's home country.
   *
   * Stored rather than recomputed, because the inputs move under it: residence
   * lives in the profile and the trip's country is often inferred from a name
   * or a boarding pass. Deriving this on every render would reclassify every
   * past trip the day somebody moves house, and the preparation page would
   * start hiding entry rules on a trip that needed them.
   *
   * Absent means nobody resolved it — which `effectiveTripScope` turns back
   * into a derivation at the point of use, and which must never be read as
   * 國外 by default.
   */
  tripScope?: TripScope;

  /**
   * How the traveller said they will get around on this trip.
   *
   * 「租車與航班資訊 應該是用戶在建立旅程時有點選才需要出現」. Asked once, when
   * the trip is created, and kept on the trip — the planner already asks the
   * same question per request (`TripPlanBrief.transport`), but that answer
   * belongs to one ask and is gone by the next, so it cannot decide which
   * preparation sections a trip opens with.
   *
   * Absent and empty both mean nobody said, which shows every section. It is
   * never read as a 'no': `services/tripSections.ts` only decides what a trip
   * OPENS with, and every section stays one tap away.
   */
  tripTransport?: BriefTransport[];

  /**
   * Which country this trip's shopping list compares prices against.
   *
   * Per-trip rather than a profile setting: a Taiwan-based traveller flying
   * to Korea may be buying for somebody in Canada. Absent means 「use my
   * residence」, which is the common case.
   */
  comparisonCountryCode?: string;
  travelBook?: TravelBook;
  createdAt?: string;
  updatedAt?: string;
  archivedAt: string;
  taxRule?: TaxRule;
  visaInfo?: VisaInfo; // New field for legacy support
  savedInspirations?: SavedInspiration[];
  flightAnchors?: FlightAnchor[];
  flightMode?: TripFlightMode;
  selectedPassportId?: string;
  travelRules?: TravelRules;
  travelRuleTaskState?: TravelRuleTaskState;
  travelRulesChecklistMigrationVersion?: number;

  /**
   * Whether anybody outside this trip may read its itinerary.
   *
   * Separate from membership, and deliberately so. `trip_invites` adds a
   * person as a member and a member sees the bills; publishing grants reading
   * of the days and nothing else — no expenses, no settlement, no companion
   * names. A visitor is a reader, not a traveller.
   *
   * Absent means private, which is what every trip written before this field
   * existed was and must remain.
   */
  visibility?: ShareVisibility;
  /** The 公開內容 switches. Absent means the generous default the sheet shows. */
  sharesOwnNotes?: boolean;
  sharesPhotos?: boolean;
  sharesPlaceDetails?: boolean;
  /** Only a 僅連結 trip has one; absent means there is no link to leak. */
  shareToken?: string;
  publishedAt?: string;
  /** Revoked is not deleted: the link stops answering, the trip stays yours. */
  revokedAt?: string;
}

/**
 * One stop of somebody else's published trip, as a visitor receives it.
 *
 * Not an `ItineraryItem`. A visitor's payload is a different thing from a
 * traveller's row — the owner's 公開內容 switches have already been applied to
 * it by `read_public_trip`, so a withheld note is absent here rather than
 * present and hidden, and there is no completion flag, no linked expense, no
 * pin. Reusing `ItineraryItem` would invite a screen to reach for a field the
 * server never sent and quietly show a blank where a traveller sees content.
 */
export interface PublishedTripStop {
  id: string;
  date?: string;
  time: string;
  title: string;
  type: ItineraryItem['type'];
  durationMinutes?: number;
  rating?: number;
  placeId?: string;
  location?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  /** The owner's own words, when 心得筆記 is shared. */
  notes?: string;
  /** The owner's own photographs, when 照片 is shared. */
  photos?: string[];
}

/** Somebody else's published trip, as the 公開行程頁 reads it. */
export interface PublishedTrip {
  id: string;
  ownerId: string;
  name: string;
  destination?: string;
  startDate?: string;
  endDate?: string;
  publishedAt?: string;
  stops: PublishedTripStop[];
}

/** A card in 「公開的旅行列表」 — enough to list a trip without opening it. */
export interface PublishedTripCard {
  id: string;
  name: string;
  destination?: string;
  startDate?: string;
  endDate?: string;
  publishedAt?: string;
  stopCount: number;
  saveCount: number;
  coverPhoto?: string;
}

/** The three figures under somebody's name on their profile. */
export interface PublicProfileCounts {
  tripCount: number;
  cityCount: number;
  collectionCount: number;
  saveCount: number;
}

export interface PassportProfile {
  id: string;
  country: string;
  countryCode?: string;
  /**
   * The expiry date the traveller typed, `YYYY-MM-DD`, or absent.
   *
   * Absent means 「nobody has said」 and must never render as valid or safe.
   * Never inferred, never defaulted, never backfilled: a date this app made
   * up is a date somebody could be turned away on.
   *
   * Device-local. It rides inside `trippie_profile` in localStorage, is not a
   * column on Supabase `profiles`, and never travels to a model — the
   * entry-rules lookup sends the passport's country code and nothing else
   * (`server.ts`), because a date plus a nationality is identity-grade data.
   */
  expiresOn?: string;
}

export interface SavedInspiration {
  id: string;
  title: string;
  country?: string;
  city?: string;
  placeName?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  placeId?: string;
  note?: string;
  content?: string;
  sourceType?: 'PLACE' | 'POST' | 'EXPERIENCE' | 'NOTE' | 'OTHER';
  sourceReference?: string;
  selectedForPlanning?: boolean;
}

export type CommunityPostStatus = 'draft' | 'published';

export interface PostComment {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  content: string;
  createdAt: string;
}

export type PostSliceType = 'place' | 'food' | 'hotel' | 'activity' | 'transport' | 'tip';
export type ExperienceNoteType = 'recommendation' | 'warning' | 'timing' | 'queue' | 'packing' | 'facility' | 'price' | 'order' | 'transport' | 'practical' | 'other';

export interface ExperienceNote {
  id: string;
  sliceId: string;
  postId: string;
  creatorId: string;
  type: ExperienceNoteType;
  text: string;
  sourceText?: string;
  createdAt: string;
}

export interface PostSlice {
  id: string;
  postId: string;
  creatorId: string;
  type: PostSliceType;
  title: string;
  summary?: string;
  country: string;
  city: string;
  placeName?: string;
  placeId?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  sourceText?: string;
  notes: ExperienceNote[];
  createdAt: string;
}

export interface CommunityPost {
  id: string;
  creatorId: string;
  authorName: string;
  authorAvatar?: string;
  title: string;
  content: string;
  country: string;
  city: string;
  coverImage?: string;
  /** Photos attached by the author, downscaled before storage. Max 10. */
  photos?: string[];
  status: CommunityPostStatus;
  /**
   * Who a published post went out to.
   *
   * 「可以看對方公開 或是設定好友可以看的旅行貼文」. Separate from `status`, which
   * says whether it was put out at all. Absent means public: every post
   * written before this existed was published under a UI whose only published
   * state was public, and narrowing somebody's audience after the fact is the
   * worse of the two errors.
   */
  visibility?: 'public' | 'friends';
  createdAt: string;
  updatedAt?: string;
  publishedAt?: string;
  slices?: PostSlice[];
}

/**
 * Where the URL came from and what it promises.
 *
 *  - `direct`: a specific product/venue page someone verified. The UI may offer
 *    查看價格, because a price really is on the other side.
 *  - `search`: a provider search result for the place. The UI says 搜尋 and never
 *    implies a product page exists.
 */
export type BookingUrlType = 'direct' | 'search';

/**
 * A place to buy or check a ticket.
 *
 * Only ever built from a URL that was declared by a trustworthy source and then
 * validated — never from a pattern filled in with a place name. A button the user
 * can click has to land somewhere real.
 */
export interface PlaceBookingOption {
  provider: 'official' | 'klook' | 'kkday' | string;
  label: string;
  /**
   * i18n key for the label, when the label is our own word rather than a brand.
   *
   * These options are built server-side, where the browser's i18n cannot be
   * reached, so the key travels with the link and the card resolves it. A link
   * labelled Klook or KKday carries no key: a brand name is the same word in
   * every language.
   */
  labelKey?: string;
  url: string;
  urlType: BookingUrlType;
  /**
   * True when this link carries our affiliate tracking.
   *
   * Set by the server where the parameter is applied, so the card never has to
   * work out which links earn a commission — the disclosure obligation attaches
   * to the link being shown, and it travels with it.
   */
  affiliate?: boolean;
  /** ISO date the URL was last checked, when it was checked at all. */
  verifiedAt?: string;
}

/**
 * Ticket and booking information for a place.
 *
 * Deliberately part of the Place / itinerary enrichment layer and never stored on
 * a SavedTravelInspiration: commerce data goes stale and is not provenance. It is
 * also never persisted onto an ItineraryItem — it is looked up for display, so a
 * price can never be silently preserved past its usefulness.
 */
export interface PlaceCommerceInfo {
  /** Undefined means "not established", which is different from false. */
  admissionRequired?: boolean;
  /**
   * Present only when it came from a trusted source and is still current. Never
   * model-generated, and never shown without `source` and `checkedAt` — a number
   * nobody can attribute or date is not a price, it is a rumour.
   */
  officialPrice?: {
    amount: number;
    currency: string;
    label?: string;
    /** Human-readable attribution, e.g. 官方網站. */
    sourceName: string;
    /** The page the amount was actually read from. */
    sourceUrl: string;
    /** ISO date the amount was read. */
    checkedAt: string;
  };
  /**
   * True when a verified price exists but is too old to present as current. The
   * card shows 查看最新票價 rather than a stale figure.
   */
  priceStale?: boolean;
  /**
   * True when a ticket has to be bought before arriving.
   *
   * 「需提前買票」. Deliberately separate from `admissionRequired`: most ticketed
   * places sell at the door, and a few — timed-entry exhibitions, 事前予約制
   * venues — turn you away without one. Saying 「buy ahead」 of a museum that
   * sells tickets at its own counter sends somebody to a website for nothing;
   * staying quiet about one that does not costs them the visit.
   *
   * Undefined means 「not established」, and nothing is claimed.
   */
  advanceBookingRequired?: boolean;
  bookingOptions?: PlaceBookingOption[];
  /** Short practical lines, e.g. 需事先預約. */
  notes?: string[];
  /** ISO timestamp of when the underlying data was last verified. */
  lastCheckedAt?: string;
}

export interface SavedExperienceNote {
  id: string;
  sourceNoteId: string;
  sourceSliceId: string;
  sourcePostId: string;
  sourceCreatorId: string;
  type: ExperienceNoteType;
  text: string;
}

/**
 * One recommendation that put a place on somebody's list.
 *
 * A place can have several. Ann recommends 藍瓶咖啡 and so does Bob, and until
 * this existed the fold kept one of them and dropped the other — recoverably
 * only when they had each written a note, because a note carries its own
 * `sourceCreatorId` and a bare recommendation carries none. §8 forbids the
 * latest sharer's identity overwriting the original author's, and losing one
 * outright is the worst version of that.
 *
 * The vocabulary is `content_saves`' — `sourceType` / `sourceId` /
 * `sourceItemId` — because that table already answers 「who created this, who
 * passed it on」 for shared content, and a second set of words for the same
 * four facts is how the two drift apart.
 */
export interface SavedPlaceSource {
  /** 'post' | 'collection' | 'trip', as `content_saves` names them. */
  sourceType: string;
  /** The post, collection or trip this came from. */
  sourceId: string;
  /** The slice or item picked out of it; absent when the whole thing was saved. */
  sourceItemId?: string;
  /** Who recommended it. Copied at save time and never recomputed. */
  sourceCreatorId: string;
  /** When this device first recorded this recommendation. */
  firstSeenAt?: string;
}

/**
 * The tag on a saved place. See `services/placeCategory`.
 *
 * Declared here rather than in that service so `types.ts` keeps importing
 * nothing — it is the file every service reads, and a cycle through it is the
 * kind of breakage that only shows up at runtime.
 */
export type PlaceCategory = 'food' | 'cafe' | 'stay' | 'sight' | 'shop' | 'transport' | 'other';

export interface SavedTravelInspiration {
  id: string;
  savedByUserId: string;
  country: string;
  city: string;
  /**
   * The ward, for naming the area this place sits in.
   *
   * 「成功載入 shibuya 那就要變成是 shibuya 區吧？」 — separate from `city` because
   * they answer different questions: a note is filed under the city somebody
   * says they went to（日本・東京）, and an area inside that city is named by
   * its ward（Shibuya）.
   */
  district?: string;
  /**
   * When this place's location was last read from the map provider.
   *
   * 「目前的結果 放到海雲台 釜山是空的」 — 「Haeundae」 is a ward with no suffix to
   * spot it by, so guessing which saves are stale from the shape of their city
   * could never be complete. Whether a record has been through the current
   * lookup is a fact, not a guess, and a save without this stamp predates the
   * split between the city and the ward.
   *
   * Written whenever resolved place data is stored, including when the lookup
   * found no ward — so a place that genuinely has none is corrected once and
   * never asked about again.
   */
  placeResolvedAt?: string;
  /**
   * 🏷️ 景點 / 餐廳 / 咖啡 / 住宿 / 購物 / 交通.
   *
   * 「每個收藏給個標籤🏷️景點、餐廳、等等」. Stored rather than derived on render
   * because both of its sources are things that happen once: the type the
   * screenshot's slice carried, and Google's `primaryType` from the lookup the
   * save already makes. Deriving it later would mean paying for a Place
   * Details call per row to print one word.
   *
   * See `placeCategory`.
   */
  category?: PlaceCategory;
  /**
   * Which version of the tag rules read this record. See `CATEGORY_RULES`.
   *
   * 「這也是景點？」 — a record settled as 「other」 is never asked again, so a
   * reading taken under rules that could not read its type stayed wrong
   * forever. This is what lets an improvement reach the records it fixes.
   */
  categoryRules?: number;
  placeName: string;
  placeId?: string;
  resolvedPlaceName?: string;
  formattedAddress?: string;
  latitude?: number;
  longitude?: number;
  placePhotoUrl?: string;
  sourcePostId: string;
  sourceSliceId: string;
  sourceCreatorId: string;
  sourceNoteIds: string[];
  /**
   * Every recommendation that put this place on the list, not just one.
   *
   * The three singular fields above keep their existing meaning and their
   * existing selection rule (`pickAttribution`) — every screen that reads them
   * reads the same value it read before. This is added beside them so the ones
   * that rule did not pick are no longer thrown away.
   *
   * Absent on records written before this existed. Read it through
   * `sourcesOf`, which derives the single entry those records imply rather
   * than making every caller remember to.
   */
  sources?: SavedPlaceSource[];
  savedAt: string;
  notes: SavedExperienceNote[];
}

export interface FlightAirport {
  iataCode: string;
  name: string;
  city: string;
  country: string;
  latitude?: number;
  longitude?: number;
}

export type TripFlightMode = 'ROUND_TRIP' | 'ONE_WAY';

export interface FlightAnchor {
  id: string;
  direction: 'OUTBOUND' | 'RETURN';
  departureAirportIata?: string;
  departureAirportCity?: string;
  departureAirportCountry?: string;
  arrivalAirportIata?: string;
  arrivalAirportCity?: string;
  arrivalAirportCountry?: string;
  departureDate: string;
  departureTime: string;
  departureAirport: string;
  departureAirportAddress?: string;
  departureAirportPlaceId?: string;
  departureAirportLatitude?: number;
  departureAirportLongitude?: number;
  arrivalDate?: string;
  arrivalTime?: string;
  arrivalAirport?: string;
  arrivalAirportAddress?: string;
  arrivalAirportPlaceId?: string;
  arrivalAirportLatitude?: number;
  arrivalAirportLongitude?: number;
  airportArrivalBufferMinutes: number;
  source: 'MANUAL';
}

export interface CurrencyOption {
  code: string;
  name: string;
  defaultRate: number; // Rough estimate defaults
}

/** How an official itinerary item came to exist. Absent on hand-entered items. */
export type ItineraryItemOrigin = 'saved_inspiration' | 'ai_suggestion';

export type ScheduleFlexibility = 'fixed' | 'flexible';

/**
 * Kinds of hard time constraint. Conflict logic keys off `scheduleFlexibility`,
 * never off the kind, so supporting a new kind needs no new conflict rules.
 */
export type FixedEventKind = 'flight' | 'train' | 'reservation' | 'ticketed_event' | 'accommodation';

/** 共同行程 or 個人行程. See `services/itineraryVisibility.ts` for the rules. */
export type ItineraryVisibility = 'shared' | 'personal';

export interface ItineraryItem {
  id: string;
  time: string;
  title: string;
  location: string;
  notes: string;
  type: 'FLIGHT' | 'HOTEL' | 'ACTIVITY' | 'FOOD' | 'TRANSPORT';
  linkedExpenseId?: string;
  date?: string;
  isCompleted?: boolean;
  placeId?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  derivedFromFlightAnchorId?: string;
  /** Minutes the item is expected to take, when the source supplied one. */
  durationMinutes?: number;
  /**
   * Provenance carried over when an AI proposal is accepted into the official
   * itinerary. `sourceInspirationIds` references SavedTravelInspiration ids and is
   * only ever set from a proposal item that already proved that linkage — a place
   * name never confers it.
   */
  /**
   * Whether this activity's time can be moved to resolve a conflict.
   *
   * Absent means flexible: sightseeing, shopping, a beach. `fixed` marks a hard
   * constraint — a flight, a train, a booked table — which Trippie may never
   * reschedule on the user's behalf.
   */
  /**
   * The traveller's own photographs of this stop, as downscaled data URLs.
   *
   * 「淺草寺啊啥的 應該要讓我點擊可以寫下日記與放照片」. Absent means none were
   * taken, which is ordinary, and must never be filled with a stock picture.
   */
  photos?: string[];
  /**
   * What they thought of it, 1–5, given while looking back.
   *
   * 「如何給淺草寺評價」 — the till could only ask about places that charged
   * for something, which excluded most of what a traveller remembers.
   */
  rating?: number;
  scheduleFlexibility?: ScheduleFlexibility;
  /**
   * User-pinned. The AI planner may never move, retime, relocate or remove a
   * pinned item; manual editing is unaffected. Absent means not pinned.
   */
  isPinned?: boolean;
  /** What kind of hard constraint this is, when it is one. */
  fixedEventKind?: FixedEventKind;
  origin?: ItineraryItemOrigin;
  /**
   * Explicit position within its day, set only once a user has dragged that day
   * into an order of their own. Absent everywhere by default, in which case the
   * day falls back to chronological order exactly as before — so adding this
   * field changes nothing until someone actually reorders something.
   */
  sortOrder?: number;
  /**
   * Whether this is the trip's item or one person's.
   *
   * 「行程並不是所有人的都會相同，所以要有可以共享本行程或是個人行程的選項」. Absent
   * means shared — which is what every item written before this field was.
   */
  visibility?: ItineraryVisibility;
  /**
   * Whose item it is, when it is personal.
   *
   * Only meaningful alongside `visibility: 'personal'`; a shared item belongs
   * to the trip, not to whoever happened to type it.
   */
  ownerUserId?: string;
  sourceInspirationIds?: string[];
  /**
   * Experience notes copied from the Saved Inspiration this item came from, so the
   * itinerary card can show them without re-reading the saved store or the source
   * CommunityPost. Only ever populated alongside a proven `sourceInspirationIds`
   * linkage — a matching place name never earns notes.
   *
   * This is the existing SavedExperienceNote shape, not a copy of the post.
   */
  savedTravelNotes?: SavedExperienceNote[];
  /**
   * Who originally shared this place, when somebody else did.
   *
   * 「來自 Ann 的東京咖啡地圖」 is the line the place detail screen prints, and
   * until this existed the creator's identity lived only inside each note
   * object — so a place somebody recommended without writing anything about
   * it arrived with nobody's name on it.
   *
   * Never the saver, and never the traveller themselves. A place found by
   * typing into the search box has no creator and this is absent.
   */
  sourceCreatorId?: string;
  /** The shared collection or trip it was taken from, for that same line. */
  sourceCollectionId?: string;
  /**
   * Whether the ticket or table this stop needs has been arranged.
   *
   * 「並且像代辦清單 要可以打勾的」. The list of places needing one is derived from
   * the plan and stays derived; 「I bought that one」 is the opposite — nothing
   * in the plan implies it — so it is the one thing here that is stored.
   *
   * On the item rather than on the device: a trip hydrates from the cloud on
   * every open, so a tick kept locally was invisible to the traveller's other
   * phone and to whoever they are travelling with, who could buy it twice.
   * Column 0029, run 2026-10-18.
   */
  ticketBought?: boolean;
}

export interface PublicTrip extends Trip {
  authorName: string;
  authorAvatar?: string;
  likes: number;
  clones: number;
  isPublic: boolean;
  tags: string[];
  photos: string[];
}

export interface MarketplaceService {
  id: string;
  providerName: string;
  providerAvatar?: string;
  /**
   * What the seller is offering.
   *
   * 'OTHER' is here because the picker in Marketplace.tsx has always offered it
   * and all three locales translate it (`marketplace.addService.typeOther`), so
   * it is a value that reaches storage. The type did not list it, which made
   * every such save a type error at the call site and left the stored value
   * undeclared — the type was describing a narrower product than the one
   * shipped.
   *
   * 'TRANSLATION' is the mirror image: no picker produces it and no locale
   * translates it, so nothing can create it and nothing can label it. It stays
   * because rows written before this comment may hold it and a stored value is
   * forever; dropping it is a data decision, not a typo fix.
   */
  serviceType: 'BOOKING' | 'TRANSLATION' | 'GUIDE' | 'OTHER';
  title: string;
  description: string;
  price: number;
  currency: string;
  rating: number;
}

/** What kind of help is being asked for. */
export type ServiceRequestType = 'task_bundle' | 'consultation' | 'accompaniment';

/**
 * A fixed list, not free text: a category someone typed their own way cannot be
 * matched against what helpers offer.
 */
export type ServiceCategory = 'booking' | 'translation' | 'consultation' | 'on_site' | 'other';

/** The human capability being asked for — what matching will compare on. */
export type AssistanceNeed = 'phone_call' | 'on_site' | 'translation' | 'multi_contact' | 'other';

export type ServiceRequestStatus = 'requested' | 'in_progress' | 'completed' | 'cancelled';

/**
 * One checklist task inside a request.
 *
 * `sourceTaskId` is the canonical to-do; `taskName` is a snapshot taken when
 * the request was published. The snapshot exists because checklist tasks are
 * not cloud-synced yet, so an id alone would be a blank line to anyone reading
 * the request anywhere else. The to-do remains the source of truth — nothing
 * here is ever written back to it.
 */
export interface ServiceRequestTask {
  sourceTaskId: string;
  taskName: string;
  position: number;
}

/**
 * One coherent job handed to a person.
 *
 * Its status is its own. Publishing a request is not completing a to-do, and
 * this status never touches `ShoppingItem.isPurchased`: ticking the checklist
 * stays the traveller's to do.
 */
export interface ServiceRequest {
  id: string;
  tripId: string;
  requestedByUserId: string;
  type: ServiceRequestType;
  title: string;
  /** The traveller's own sentence about what they want, optional. */
  goal?: string;
  serviceCategory: ServiceCategory;
  /** Country, plus a city or venue when the traveller adds one. */
  location: string;
  /** Left empty unless the traveller says so — a guessed date is worse than none. */
  requestedDate?: string;
  requestedTime?: string;
  languageNeeds: string[];
  assistanceNeeds: AssistanceNeed[];
  status: ServiceRequestStatus;
  createdAt: string;
  tasks: ServiceRequestTask[];
}

export interface InboxMessage {
  id: string;
  serviceTitle: string;
  sender: string;
  lastMessage: string;
  time: string;
  unread: boolean;
}

export interface UserProfile {
  id: string;
  name: string;
  avatar?: string;
  points: number;
  trippieCoins: number;
  level: number;
  passports?: PassportProfile[];
  defaultPassportId?: string;
  /**
   * Where the traveller lives, as an ISO country code.
   *
   * Not their passport. 「護照國籍不等於居住地」 is already written into the
   * travel-rules prompt, and the research has been sending
   * `residenceStatus: 'unknown'` ever since because nothing ever asked — so
   * tax-refund eligibility has never been answerable.
   *
   * The shopping list needs it for a second reason: 「回台灣買比較便宜」 is a
   * comparison against where the suitcase is going, and guessing that from a
   * passport sends somebody home with things that were cheaper at home.
   *
   * Absent means nobody said. It is asked for, never inferred from
   * nationality, IP or GPS.
   */
  residenceCountryCode?: string;
}

export type AuthStatus = 'loading' | 'anonymous' | 'authenticated';

export interface TravelBook {
  tripId: string;
  summary: string;
  trajectory: string[]; // List of locations/highlights
  aiNarrative: string;
  coverPhoto?: string;
}

export interface SummaryStats {
  totalTWD: number;
  byPhase: Record<Phase, number>;
  byCategory: Record<string, number>;
}

import { entryPoints, worthListing } from '../services/entryPoints';
import type { BriefTransport } from '../services/tripPlanBrief';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n/config';
import { isPassportAdvisory } from '../services/entryRuleGrouping';
import { PassportExpiryState } from '../services/passportExpiryState';
import { travelRulesErrorMessage } from '../services/travelRulesErrorMessage';
import { useTicketTodos } from './useTicketTodos';
import { ERRAND_ID_PREFIX, ticketErrands } from '../services/ticketErrands';
import { planningDestination } from '../services/planningDestination';
import React, { useEffect, useState } from 'react';
import { HelpRequest } from '../services/serviceMatching';
import { classifyTask } from '../services/taskAssistance';
import { TaskBundleProposal } from '../services/taskBundling';
import { suggestTaskBundles } from '../services/serviceBundleSuggestion';
import { ActivityPlanProposal, fetchActivityPlans } from '../services/activityPlanProposal';
import ActivityPlanCards from './ActivityPlanCards';
import { tripDays, tripDaysBrief } from '../services/tripFreeDays';
import ServiceRequestSheet from './ServiceRequestSheet';
import { ServiceRequest } from '../types';
import { AlertTriangle, ArrowRight, ArrowUpRight, BadgeCheck, ChevronRight, ExternalLink, FileText, Lightbulb, Luggage, CalendarDays, CheckCircle2, Circle, Compass, MapPinned, Plane, Plug, Receipt, ShoppingBag, Sparkles, Users, ChevronDown, ChevronUp, Handshake, Ticket, Check } from 'lucide-react';
import { openAppWithFallback, browserLaunchEnvironment } from '../services/appLaunch';
import { CommunityPost, Expense, ItineraryItem, SavedTravelInspiration, ShoppingItem, TravelRules } from '../types';
import { fetchSuggestedPlaces } from '../services/preparationSuggestionService';
import { DestinationTip, getDestinationTips } from '../services/destinationTips';
import { powerAdviceLines, powerHeadline, powerProfileFor } from '../services/powerAndPlugs';
import { interpolationFor } from '../services/localeList';
import PlugTypeIcon from './PlugTypeIcon';
import { findOfficialLink } from '../services/officialTravelLinks';

/**
 * Formalities you complete by filling something in. Only these carry a link.
 *
 * A link under 護照效期 pointed at the passport agency, which has nothing for
 * someone who only needs to check an expiry date — and a button that leads
 * somewhere useless teaches people to stop pressing the ones that are not.
 */
const FILLABLE_ACTIONS = new Set([
  'visa_or_eta',
  'health_declaration',
  'customs_declaration',
  'arrival_form',
]);

/**
 * The official page for one formality, when there is something to fill in.
 *
 * The research returns a source with each item, so that is what is shown: the
 * page the guidance was actually read from, rather than a second answer from a
 * table maintained here. The table stays as a fallback for items the lookup
 * returns without one — an application with nowhere to go is the gap that
 * sends people to a search engine full of paid intermediaries.
 */
const officialLinkFor = (
  task: ShoppingItem,
  country?: string,
): { label: string; url: string } | null => {
  if (!FILLABLE_ACTIONS.has(task.travelRuleActionType ?? '')) return null;
  const source = task.source;
  if (source?.url) {
    return { label: source.publisher || source.title || i18n.t('plan.officialSite'), url: source.url };
  }
  return findOfficialLink(country, task.name);
};
import { splitSharedPrefix } from '../services/sharedLabelPrefix';
import { PASSPORT_OPTIONS } from '../services/passportOptions';
import { isGuidanceOutdated } from '../services/entryRuleFreshness';
import { communityHighlights } from '../services/communityHighlights';
import { todoLinksFor } from '../services/todoLinks';
import { BriefQuestion } from '../services/travellerBrief';
import { ANCHOR_LABEL, anchorsBrief, missingAnchors } from '../services/planningAnchors';
import { anchorContradictions } from '../services/anchorContradictions';
import type { FlightAnchor, ItineraryItem as PlanItineraryItem } from '../types';
import type { FlightArrival } from '../services/stayIntake';
import type { ParsedFlight } from '../services/flightIntake';
import type { StaySpan } from '../services/stayIntake';
import PlanScreenshotIntake from './PlanScreenshotIntake';
import type { ParsedRental } from '../services/rentalIntake';
import type { ItinerarySlice } from '../services/itineraryImageSlices';
import { placeWhereLabel } from '../services/placeWhereLabel';

interface Props {
  /**
   * What 告訴我你的旅行計畫 already collected, said back to the model.
   *
   * 「前面表單填好的資訊可以儲存帶入到這邊」 — this planner asked for one
   * sentence while the form beside it already held the people, the pace and
   * the car. Everything answered once was being asked for again by
   * implication, and usually not answered twice.
   */
  travellerBrief?: string;
  /** The same answers as short chips, so the traveller can see them. */
  briefChips?: string[];
  /** Openers built from the brief, and the one gap worth asking about. */
  promptQuestions?: BriefQuestion[];
  /**
   * The trip's fixed points: when they land, where they sleep.
   *
   * 「要先確定航班與住宿地點 才能相應依據這兩個點做規劃」. Without these the
   * planner cannot group a day geographically or know that the arrival day is
   * half a day, so it is not allowed to run at all. See `planningAnchors`.
   */
  flightAnchors?: FlightAnchor[];
  stays?: StaySpan[];
  /** Takes the traveller to the cards that collect them. */
  onAddAnchors?: () => void;
  /** 「新增一個上傳截圖的入口」. Omit to hide the entry entirely. */
  onAddRentalFromScreenshot?: (rental: ParsedRental) => void;
  onSavePlacesFromScreenshot?: (slices: ItinerarySlice[]) => Promise<number> | number;
  /*
    The other two kinds, filed here rather than sent to another screen.

    「這個不能直接讓用戶在這個介面上傳」 — this card refuses to plan without
    flights and a hotel, so the upload under that refusal has to accept them.
  */
  onAddStayItemsFromScreenshot?: (items: PlanItineraryItem[]) => void;
  onAddFlightAnchorsFromScreenshot?: (anchors: FlightAnchor[]) => void;
  screenshotFlightArrivals?: FlightArrival[];
  /** 「跳出問用戶是否建立新旅行 或是要捨棄這個紀錄」. */
  onStartTripFromScreenshotFlights?: (flights: ParsedFlight[]) => void;
  expenses: Expense[];
  shoppingList: ShoppingItem[];
  itinerary: ItineraryItem[];
  companionCount: number;
  dateRange: string;
  onContinuePlanning: () => void;
  onEnterTripMode: () => void;
  /**
   * Opens the traveller list from the 旅行成員 tile.
   *
   * The tile was the only place the count appeared and it led nowhere, so
   * 「2 人」 was a number with no way to ask who. On a trip where one of the two
   * had silently lost her seat four times, that was the question.
   */
  onManageMembers?: () => void;
  onExploreInspiration: () => void;
  destination?: string;
  destinationCountry?: string;
  travelRules?: TravelRules;
  /**
   * 'plan' is the whole pre-trip screen. 'reference' keeps only what stays
   * useful once the trip has started — the entry rules, the cautions, the
   * local know-how and the assistant — so a trip already under way shows them
   * instead of hiding them behind a phase it has passed.
   */
  variant?: 'plan' | 'reference';
  /** Hands a question or a to-do to the service tab, worded as the traveller wrote it. */
  onRequestHumanHelp?: (request: HelpRequest) => void;
  /**
   * Marks the ticket or table for an itinerary stop as arranged.
   *
   * 「並且像代辦清單 要可以打勾的」. Written onto the itinerary item, so it reaches
   * the traveller's other phone and whoever they are travelling with. Omitted
   * and the boxes are not offered: a checkbox that cannot persist is worse
   * than a list without one.
   */
  onToggleTicketBought?: (itemId: string, bought: boolean) => void;
  /**
   * Publishes one request covering the tasks the traveller selected. Publishing
   * is not completing: the checklist ticks stay theirs.
   */
  onPublishServiceRequest?: (
    draft: Omit<ServiceRequest, 'id' | 'tripId' | 'requestedByUserId' | 'createdAt' | 'status'>,
  ) => void;
  /** Whether a passport with a country code is on file, so the lookup can run. */
  hasPassport: boolean;
  /** The passport the lookup will use, named rather than assumed. */
  passportLabel?: string;
  /** The expiry date the traveller typed, `YYYY-MM-DD`, or absent. */
  passportExpiry?: string;
  /**
   * What may be said about that date, from `passportExpiryState` — computed
   * once by the caller so every passport surface agrees. No 「valid」 state
   * exists: validity beyond the stay is a per-destination rule.
   */
  passportExpiryState?: PassportExpiryState;
  /** Runs the entry-rules lookup with the default passport. */
  // `Promise<unknown>`, not `Promise<void>`: the app's handler resolves with the
  // researched TravelRules. Both call sites here only await it and read the
  // result from props on the next render, so the resolved value is deliberately
  // unused — but declaring it `void` made every caller a type error.
  onResearchEntryRules: () => Promise<unknown> | void;
  /** Opens the full identity sheet, for choosing a different passport. */
  onOpenIdentity: () => void;
  /** Passports on file, so the picker is filled in place. */
  /** Country code of the passport the lookup will use, if any. */
  passportCountryCode?: string;
  /** Choosing a country creates or selects that passport. */
  onSelectPassportCountry: (countryCode: string) => void;
  onChangeDestination: (value: string) => void;
  /**
   * Whether this trip leaves the traveller's home country.
   *
   * 'domestic' hides every block that only means something across a border:
   * the entry rules, the 注意事項 advisories, and 電壓與插座. A weekend in 台南
   * has no visa, and a passport-expiry card sitting on that screen teaches the
   * traveller that every other preparation item is decoration too.
   *
   * 「國內旅遊不用插座提示」 — the power card was written after this comment and
   * never added to it, so it shipped ungated and told a 台灣 trip what a
   * Taiwanese socket looks like. `domesticHidesEveryBorderBlock` in
   * `tests/domesticTripHidesEntryRules.test.tsx` now fails if a fourth one is
   * added the same way: the list in a comment is not a guard.
   *
   * Nothing else changes. The readiness number counts shopping pre-tasks and
   * ticket to-dos (`totalTasks` below) and has never counted entry rules, so
   * hiding them cannot move it — 「不得將隱藏的跨境事項計入準備完成率」 holds by
   * construction rather than by a second rule that could drift from this one.
   *
   * Undefined means nobody resolved it, and an unresolved trip keeps showing
   * the rules. Hiding an entry requirement on a guess is the one error here
   * that a traveller discovers at a border.
   */
  tripScope?: 'domestic' | 'international';
  /** How the traveller said they would get around, so the boarding-pass ask and the 航班資訊 form reach the same answer. */
  tripTransport?: BriefTransport[];
  /** Departure date, used to spot guidance whose period has already passed. */
  tripStartDate?: string;
  /**
   * Published posts about this destination, offered to the assistant as
   * first-hand experience. Travellers' accounts, not official rules — the
   * prompt is told the difference and the answer links back to whichever it
   * used, so a reader can judge the source themselves.
   */
  communityPosts: CommunityPost[];
  onOpenPost: (postId: string) => void;
  /** Saves across all posts, used to rank what travellers recommend here. */
  savedInspirations: SavedTravelInspiration[];
  onTogglePreparationItem: (id: string) => void;
  onAddPreparationItems: (items: string[]) => void;
  /** Applies a confirmed plan through the existing itinerary acceptance path. */
  onApplyPlanOption?: (items: ItineraryItem[]) => void;
  /** Trip origin, so travel time can be measured rather than guessed. */
  originLatitude?: number;
  originLongitude?: number;
  tripEndDate?: string;
  /** Behavioural events. Being shown an option is not evidence of preference. */
  onPlanOptionsShown?: (requestId: string, options: ActivityPlanProposal[]) => void;
  /** What the traveller asked to have changed, in their own words. */
  onPlanRevisionRequested?: (requestId: string, plan: ActivityPlanProposal, feedback: string) => void;
  onPlanOptionSelected?: (requestId: string, option: ActivityPlanProposal, shown: ActivityPlanProposal[]) => void;
  onPlanOptionDismissed?: (requestId: string, option: ActivityPlanProposal, shown: ActivityPlanProposal[]) => void;
  onPlanAddedToItinerary?: (
    requestId: string,
    option: ActivityPlanProposal,
    shown: ActivityPlanProposal[],
    itemIds: string[],
  ) => void;
  /**
   * What this traveller has actually spent per day on past trips, phrased as an
   * observation. Given to the planner as context, never as a stated budget.
   */
  budgetBrief?: string;
}

/* Tinted tiles, cycled. Colour here carries no meaning — it separates tiles
   at a glance, which is what the Founder's mockup is doing. */
const RULE_TONES = [
  { surface: 'bg-[#f3f0ff]', title_color: 'text-[#4c1d95]', icon_color: 'text-violet-600', icon: FileText },
  { surface: 'bg-[#eafaf1]', title_color: 'text-[#065f46]', icon_color: 'text-emerald-600', icon: BadgeCheck },
  { surface: 'bg-slate-100', title_color: 'text-[#11183d]', icon_color: 'text-slate-500', icon: Luggage },
];

/* One short line per kind of formality. The research's own description is a
   paragraph written to be read in full; cut to two lines on a card it stops
   mid-clause and says nothing. What the card needs is what this item is about,
   which the action type already tells us. */
const RULE_SUMMARIES: Record<string, string> = {
  visa_or_eta: 'plan.action.visa_or_eta',
  passport_validity: 'plan.action.passport_validity',
  health_declaration: 'plan.action.health_declaration',
  customs_declaration: 'plan.action.customs_declaration',
  arrival_form: 'plan.action.arrival_form',
  required_documents: 'plan.action.required_documents',
  onward_travel: 'plan.action.onward_travel',
  other: 'plan.action.other',
};

/* i18n keys, not display text. They are resolved at the render site below;
   the earlier version rendered this map directly and put the literal string
   "plan.tip.payment" on screen for four of the five kinds. */
const TIP_LABELS: Record<DestinationTip['kind'], string> = {
  app: 'plan.tip.app',
  payment: 'plan.tip.payment',
  transport: 'plan.tip.transport',
  connectivity: 'plan.tip.connectivity',
  custom: 'plan.tip.custom',
};

const TripPlanOverview: React.FC<Props> = ({
  travellerBrief = '',
  briefChips = [],
  promptQuestions = [], flightAnchors = [], stays = [], onAddAnchors, onAddRentalFromScreenshot, onSavePlacesFromScreenshot, onAddStayItemsFromScreenshot, onAddFlightAnchorsFromScreenshot, screenshotFlightArrivals = [], onStartTripFromScreenshotFlights, expenses, shoppingList, itinerary, companionCount, dateRange, onContinuePlanning, onEnterTripMode, onManageMembers, onExploreInspiration, destination, destinationCountry, tripScope, tripTransport, travelRules, variant = 'plan', onRequestHumanHelp, onToggleTicketBought, onPublishServiceRequest, hasPassport, passportLabel, passportExpiry, passportExpiryState = 'absent', onResearchEntryRules, onOpenIdentity, passportCountryCode, onSelectPassportCountry, onChangeDestination, tripStartDate, communityPosts, onOpenPost, savedInspirations, onTogglePreparationItem, onAddPreparationItems, onApplyPlanOption, budgetBrief, originLatitude, originLongitude, tripEndDate, onPlanOptionsShown, onPlanRevisionRequested, onPlanOptionSelected, onPlanOptionDismissed, onPlanAddedToItinerary }) => {
  const { t } = useTranslation();
  const shoppingPreTasks = shoppingList.filter(item => item.phase === 'pre');
  /*
    A domestic trip does not count the border paperwork it no longer shows.

    Founder V-8 B: entry-rule items added while the trip was 國外 STAY in the
    stored list — nothing is deleted, and switching back brings them straight
    back with their ticks intact. They simply leave the readiness fraction
    while the trip is 國內.

    Both ends of the fraction, which is the part that is easy to get wrong:
    dropping them from the numerator alone would report 4/10 on a trip with
    four things left to do, and tell the traveller they are behind on work
    that is not on their screen.
  */
  const preTasks = tripScope === 'domestic'
    ? shoppingPreTasks.filter(item => item.sourceType !== 'travel_rules')
    : shoppingPreTasks;
  /*
    「行程表上若有需要訂門票的景點或活動 就要放在前面的待辦事項欄位」.

    The itinerary card has said 需購票 for hours; this panel, whose whole job
    is 「what still has to be done」, counted only the shopping list. See
    `useTicketTodos`.
  */
  const ticketTodos = useTicketTodos(itinerary);
  /* 「要可以打勾的」. The one fact here nothing in the plan implies. */
  /*
    Which of them are already arranged.

    Read off the plan, not off this device. The tick used to live in
    localStorage because the itinerary row had nowhere to put it — so the
    traveller's other phone saw an unticked list, and whoever they are
    travelling with could buy the same ticket again. Column `ticket_bought`
    landed 2026-10-18 and the itinerary is one of the three things that sync.
  */
  const bought = itinerary.filter(item => item.ticketBought === true).map(item => item.id);
  const completed = preTasks.filter(item => 'completed' in item ? item.completed : item.isPurchased);
  const pending = preTasks.filter(item => !('completed' in item ? item.completed : item.isPurchased));
  /*
    Tickets count as preparation, because they are.

    「要可以打勾的」 — a row with a checkbox that the headline above it ignores
    is a tick that changes nothing. 「還有 1 項」 was counting the shopping list
    while three unbought tickets sat below it.
  */
  const totalTasks = preTasks.length + ticketTodos.length;
  const doneTasks = completed.length + ticketTodos.filter(todo => bought.includes(todo.itemId)).length;
  const openTasks = totalTasks - doneTasks;

  const preExpenses = expenses.filter(expense => expense.phase === 'pre');
  const total = preExpenses.reduce((sum, expense) => sum + expense.twdAmount, 0);
  const [isGenerating, setIsGenerating] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  /** Venue site per to-do name, resolved from the map service. */
  const [taskVenues, setTaskVenues] = useState<Record<string, { name: string; websiteUrl?: string }>>({});
  /** To-dos picked out to hand to a person; nothing is published until confirmed. */
  const [selectedHelpTaskIds, setSelectedHelpTaskIds] = useState<string[]>([]);
  const [isPublishingHelp, setIsPublishingHelp] = useState(false);
  const [bundleProposal, setBundleProposal] = useState<TaskBundleProposal | null>(null);
  const [planOptions, setPlanOptions] = useState<ActivityPlanProposal[]>([]);
  const [planIntro, setPlanIntro] = useState('');
  const [planRequestId, setPlanRequestId] = useState('');
  const [planSources, setPlanSources] = useState<Array<{ title?: string; url?: string }>>([]);
  const [planError, setPlanError] = useState('');
  const [planGrounded, setPlanGrounded] = useState(true);
  const [planUngroundedReason, setPlanUngroundedReason] = useState<'quota' | 'error' | undefined>();
  const [isRevisingPlan, setIsRevisingPlan] = useState(false);
  const [showAllRules, setShowAllRules] = useState(false);
  const [researching, setResearching] = useState(false);
  const [researchError, setResearchError] = useState('');
  const context = destination?.trim();
  /*
    「每個國家在行前 都要提醒電壓跟插座這件事 目前都沒有提醒到」.

    A hand-written table, not a research call: a country's mains voltage and
    plug standard are durably true, and the AI lookup above is for the things
    that are not. See `powerAndPlugs`.
  */
  /*
    One value for 「where this trip goes」, 「為何不能點」.

    The field showed 墨西哥 — because it falls back to `destination` when the
    country was never resolved — and the button beside it was disabled on
    `!destinationCountry`, which was empty. So the screen displayed a
    destination and refused to act on the one it was displaying, with no way
    to tell from the outside which of the two was lying.

    The same shape as every other one of these: two readings of one fact, and
    the stricter one is the one nobody can see. `handleResearchTravelRules`
    uses the trip's own destination text anyway, so the gate was stricter than
    the thing it was guarding.
  */
  const lookupDestination = (destinationCountry || destination || '').trim();
  const power = powerProfileFor(lookupDestination);
  const localTips = getDestinationTips(destinationCountry || destination);
  // What the traveller last asked about, so the recommendations answer the
  // question rather than the country. Kept separate from the live textarea: the
  // list should not churn on every keystroke.
  const [askedTopic, setAskedTopic] = useState('');
  // Which days are free and which hold something pinned. Counted from the
  // itinerary, never asked of the model.
  const planDays = tripDays({ startDate: tripStartDate, endDate: tripEndDate, itinerary });
  const highlights = communityHighlights({
    posts: communityPosts,
    saved: savedInspirations,
    country: destinationCountry,
    destination,
    topic: askedTopic,
  });
  // Two different things had been sharing one list. Entry formalities come
  // from the travel-rules lookup and are what a country requires; everything
  // else is what this traveller decided to do. Calling the section 入境規定
  // made the mixing obvious — a ski-hire enquiry is not an entry rule.
  const travelRuleTasks = shoppingPreTasks.filter(task => task.sourceType === 'travel_rules');
  // Passport validity is not something the destination asks you to do on
  // arrival — it is a condition your own document has to meet before you
  // leave. It reads as a caution, so it belongs with the cautions.
  // One home: `isPassportAdvisory` reads the structured action type, so this
  // grouping survives the model answering in the traveller's own language.
  // Every formality the destination asks for stays here; three fit across a
  // phone and the rest scroll. Capping the list and spilling the remainder
  // into the cautions put 入境卡 — a requirement — under 注意事項, which reads
  // as optional.
  const entryRules = travelRuleTasks.filter(task => !isPassportAdvisory(task));
  const advisoryTasks = travelRuleTasks.filter(isPassportAdvisory);
  const ownTasks = shoppingPreTasks.filter(task => task.sourceType !== 'travel_rules');

  /**
   * Which to-dos may be handed to a person, decided by rule rather than by a
   * model: misreading a free lookup as errand work turns it into a request
   * someone pays for, and misreading errand work as a lookup silently removes
   * the only option that would have helped.
   */
  const helpEligibleIds = new Set(
    ownTasks
      .filter(
        task =>
          !task.isPurchased &&
          classifyTask(task, { hasResolvedVenue: Boolean(taskVenues[task.name]) }) === 'human',
      )
      .map(task => task.id),
  );
  /*
    The bookings and tickets, as errands somebody else could run.

    「這邊就是可以服務功能可以出現的地方～ 可以發包要求給別人」. See `ticketErrands`.
  */
  const ticketErrandTasks = ticketErrands(ticketTodos
    .filter(todo => !bought.includes(todo.itemId))
    .map(todo => ({
      itemId: todo.itemId,
      placeName: todo.placeName,
      kind: todo.kind,
      date: todo.date,
      bookingUrl: todo.bookingOptions?.[0]?.url,
    })));

  const helpEligibleTasks = [
    ...ownTasks.filter(task => helpEligibleIds.has(task.id)),
    ...ticketErrandTasks,
  ];
  const selectedHelpTasks = helpEligibleTasks.filter(task => selectedHelpTaskIds.includes(task.id));
  const toggleHelpTask = (taskId: string) =>
    setSelectedHelpTaskIds(current =>
      current.includes(taskId) ? current.filter(id => id !== taskId) : [...current, taskId],
    );

  const helpEligibleKey = helpEligibleTasks.map(task => task.id).join('|');
  useEffect(() => {
    // Asked for once the traveller opens the sheet, never before: a grouping
    // suggestion nobody asked to see is a model call on every render.
    if (!isPublishingHelp) return;
    let cancelled = false;
    suggestTaskBundles(helpEligibleTasks, destinationCountry || destination).then(proposals => {
      if (cancelled) return;
      // The one that covers most of what is already selected, so the suggestion
      // answers the selection rather than replacing it.
      const best = proposals
        .slice()
        .sort(
          (a, b) =>
            b.taskIds.filter(id => selectedHelpTaskIds.includes(id)).length -
            a.taskIds.filter(id => selectedHelpTaskIds.includes(id)).length,
        )[0];
      setBundleProposal(best ?? null);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPublishingHelp, helpEligibleKey, destinationCountry, destination]);

  const ownTaskNames = ownTasks.map(task => task.name).join('|');
  useEffect(() => {
    // A to-do that names a venue deserves the venue's own booking page, not
    // just a pin. The site comes from the map service's record of the place —
    // a URL nobody wrote for this purpose and nobody can invent.
    const names = ownTaskNames ? ownTaskNames.split('|').filter(Boolean).slice(0, 6) : [];
    const place = planningDestination(destination, destinationCountry);
    if (!names.length || !place) return;
    let cancelled = false;
    void fetchSuggestedPlaces(names.map(name => `${name} ${place}`)).then(groups => {
      if (cancelled) return;
      const next: Record<string, { name: string; websiteUrl?: string }> = {};
      groups.forEach(group => {
        const taskName = names.find(name => group.query.startsWith(name));
        const top = group.places[0];
        if (taskName && top) next[taskName] = { name: top.name, websiteUrl: top.websiteUrl };
      });
      setTaskVenues(next);
    });
    return () => {
      cancelled = true;
    };
  }, [ownTaskNames, destination, destinationCountry]);

  // When every formality carries the same name, the tile keeps only what tells
  // them apart. The full official name is still in the detail panel, which is
  // where someone checks what to search for.
  const ruleLabels = splitSharedPrefix(entryRules.map(task => task.name));
  // Advisories: the part of the entry research that is not a task. It has been
  // fetched all along and shown nowhere, so travellers never saw the customs
  // limits and stay conditions behind the checklist items.
  // The narrative summary restates whatever the tiles already say — the same
  // visa rule in different words — so it is shown only when there are no tiles
  // to carry it. Deciding this by wording was tried and does not work: two
  // phrasings of one rule share barely more text than two unrelated rules.
  const entrySummary = (travelRules?.entry?.summary || travelRules?.entry?.guidance || '').trim();
  /**
   * Whether this trip has been looked up at all, which is not the same as
   * whether the lookup found anything.
   *
   * 「產出之後不該再能夠按查詢」 — a search that returned no required formalities
   * rendered the first-time call to action above its own result, so the one
   * screen said both 「nothing has been looked up」 and, underneath, what the
   * lookup had said.
   */
  const alreadyLooked = Boolean(entrySummary) || Boolean(travelRules?.generatedAt);
  /** The day the rules were written, so a stale list cannot pass for a current one. */
  const lookedUpOn = travelRules?.generatedAt ? String(travelRules.generatedAt).slice(0, 10) : '';
  const entrySources = travelRules?.entry?.sources ?? [];
  const expandedTask = shoppingPreTasks.find(task => task.id === expandedTaskId);
  const expandedLink = expandedTask ? officialLinkFor(expandedTask, destinationCountry || destination) : null;

  /**
   * A revised version of one plan, asked for in the traveller's own words.
   *
   * Goes through the same endpoint as the first request, so the revision is
   * held to the same rules — the derived duration, the preparation
   * cross-check, the price hierarchy. The revised plan keeps the original's
   * id so the card the traveller is reading stays open underneath them.
   */
  const handleRevisePlan = async (plan: ActivityPlanProposal, feedback: string) => {
    if (isRevisingPlan) return;
    setIsRevisingPlan(true);
    setPlanError('');
    try {
      const result = await fetchActivityPlans({
        intent: askedTopic || plan.title,
        destination: planningDestination(destination, destinationCountry),
        originLatitude,
        originLongitude,
        startDate: tripStartDate,
        endDate: tripEndDate,
        daysBrief: tripDaysBrief(planDays),
        travellerBrief,
        anchorsBrief: contradictions.length > 0 ? '' : anchorsBrief({ flightAnchors, stays }),
        budgetBrief,
        revising: { plan, feedback },
      });
      const revised = result.options[0];
      if (!revised) {
        setPlanError(t('plan.reviseFailed'));
        return;
      }
      onPlanRevisionRequested?.(planRequestId, plan, feedback);
      setPlanOptions(current => current.map(option => (
        option.id === plan.id ? { ...revised, id: plan.id } : option
      )));
    } catch (error) {
      setPlanError(error instanceof Error ? error.message : t('plan.reviseUnavailable'));
    } finally {
      setIsRevisingPlan(false);
    }
  };

  /*
    「提示詞應該要多選的 可以讓用戶選很多」.

    Kept beside the typed text rather than written into it. Tapping used to
    overwrite the box, so a second tap destroyed the first — and once a
    suggestion is in the textarea it is just characters: the app can no
    longer tell what was chosen from what was typed, so it cannot show the
    choice back or let it be taken off again.
  */
  const [picked, setPicked] = useState<string[]>([]);
  const togglePick = (suggestion: string) =>
    setPicked(current => current.includes(suggestion)
      ? current.filter(other => other !== suggestion)
      : [...current, suggestion]);

  /** Everything the traveller has said this time, chosen or typed. */
  const askText = [...picked, prompt.trim()].filter(Boolean).join(t('settle.listSeparator'));

  /*
    The two things a plan is shaped around, and whether this trip has them.

    「要先確定航班與住宿地點 才能相應依據這兩個點做規劃」. Asked for as a gate
    rather than a hint, and the reason is that the output does not look any
    different: a plan written without knowing where the traveller sleeps reads
    exactly like one written with it, right up to the day they try to use it.
  */
  const missing = missingAnchors({ flightAnchors, stays, tripScope, tripTransport });

  /*
    Flights that disagree with the trip they are on.

    「有一個問題點：我的標題是沖繩」 — a 沖繩 trip, 11/05–11/10, carrying a
    ticket to 成田 on 10/20. Both facts sat on the same screen and nothing
    read them together.

    The planner is fed these as fact now, so a contradicted anchor is
    withheld from the brief rather than sent with a caveat: the model cannot
    weigh our doubt against our own precise times. See
    `anchorContradictions`.
  */
  const contradictions = anchorContradictions({
    anchors: flightAnchors,
    destination,
    tripStartDate,
    tripEndDate,
  });

  /*
    One upload, placed by what the trip still needs.

    「為什麼分兩個格子啊」 — the gate said 「去補航班住宿」 and the box directly
    under it was how you added them, in a second dashed frame of its own. Two
    frames for one job reads as two unrelated things, and it put the slower
    path (typing it in) on the primary button while the faster one sat below
    looking optional.

    So it moves inside the gate while the gate is up, and back under the box
    once it lifts — where it is still how the car hire, the tickets and the
    saved places arrive.
  */
  const screenshotIntake = onAddRentalFromScreenshot && onSavePlacesFromScreenshot
    && onAddStayItemsFromScreenshot && onAddFlightAnchorsFromScreenshot
    ? (
      <PlanScreenshotIntake
        /*
          A button for each thing the trip is still missing, and only those.

          「一開始就已上傳機票，因此這個欄位這邊要先判讀用戶是否上傳過了」 — the
          line above already says 先補上住宿資訊, singular. Offering 機票 beside
          it is the card contradicting itself one row later.
        */
        offerKindShortcuts={missing.map(item => (item === 'flights' ? 'flight' : 'stay'))}
        destination={destination}
        destinationCountry={destinationCountry}
        onAddRental={onAddRentalFromScreenshot}
        onSavePlaces={onSavePlacesFromScreenshot}
        onAddStayItems={onAddStayItemsFromScreenshot}
        onAddFlightAnchors={onAddFlightAnchorsFromScreenshot}
        flightArrivals={screenshotFlightArrivals}
        onStartTripFromFlights={onStartTripFromScreenshotFlights}
        tripStartDate={tripStartDate}
        tripEndDate={tripEndDate}
      />
    )
    : null;

  const handleGenerate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const question = askText;
    if (!question || isGenerating) return;

    setIsGenerating(true);
    setAskedTopic(question);
    setPlanOptions([]);
    setPlanError('');
    setPlanIntro('');
    setPlanSources([]);

    // One question, one answer. 「我想滑雪」 is a decision before it is a packing
    // list, so the only thing this asks for is plans — the preparation list
    // belongs to whichever plan gets chosen, and arrives with it.
    //
    // This used to call the older preparation endpoint alongside the planner.
    // Both answered the same question at their own speed, so the screen grew a
    // checklist, then shoved it down when the plans landed: two jumps for one
    // question, and a list of things to prepare for a trip nobody had decided
    // on yet.
    try {
      const result = await fetchActivityPlans({
        intent: question,
        destination: planningDestination(destination, destinationCountry),
        originLatitude,
        originLongitude,
        startDate: tripStartDate,
        endDate: tripEndDate,
        daysBrief: tripDaysBrief(planDays),
        travellerBrief,
        // The flights and the hotel, which the planner never used to see.
        anchorsBrief: contradictions.length > 0 ? '' : anchorsBrief({ flightAnchors, stays }),
        budgetBrief,
      });
      setPlanOptions(result.options);
      setPlanIntro(result.intro || '');
      setPlanRequestId(result.requestId);
      setPlanSources(result.sources);
      setPlanGrounded(result.grounded);
      setPlanUngroundedReason(result.ungroundedReason);
      onPlanOptionsShown?.(result.requestId, result.options);
    } catch (error) {
      setPlanError(error instanceof Error ? error.message : t('plan.lookupUnavailable'));
    } finally {
      setIsGenerating(false);
    }
  };

  const planOnly = variant === 'plan';
  /*
    「他直接跳旅行中 但旅行前的總覽 沒有」.

    A trip is 旅行中 from its first day, which is right — and it meant the
    preparation panel disappeared at 01:27 on the morning of a 04:35 flight,
    with items still unticked. A checklist that vanishes while it still has
    work on it is worse than no checklist: the traveller was using it.

    So it stays for as long as it has something to say, and goes quiet on its
    own once everything is done. Nothing to tap, nothing to configure.
  */
  const showPreparation = planOnly || openTasks > 0;

  return (
    <div className="space-y-3 pb-4">
      {showPreparation && <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="mb-2 text-xs font-black uppercase tracking-[.18em] text-violet-600">{t('plan.readinessTitle')}</div>
            {totalTasks > 0 ? (
              <><div className="text-2xl font-black text-[#11183d]">{t('plan.doneCount', { count: doneTasks })}</div><p className="mt-1 text-sm text-slate-500">{t('plan.openCount', { count: openTasks })}</p></>
            ) : (
              <><div className="text-xl font-black text-[#11183d]">{t('plan.noTasksYet')}</div><p className="mt-1 text-sm text-slate-500">{t('plan.noTasksBlurb')}</p></>
            )}
          </div>
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-violet-50 text-violet-600"><Plane size={27} /></div>
        </div>
        {totalTasks > 0 && <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-gradient-to-r from-blue-600 to-violet-600" style={{ width: `${(doneTasks / totalTasks) * 100}%` }} /></div>}

        {/*
          Tickets, beside the rest of what has to happen before leaving.

          「這裡要能夠跳出購票連結 並且像代辦清單 要可以打勾的」.

          It listed the museums and stopped there, so the panel named the work
          and left the traveller to go and find the page — and there was no way
          to say 「bought」, so three places that were already paid for sat there
          looking outstanding.

          I argued against the tick: buying happens on somebody else's site, so
          the box states what the traveller says rather than what we saw. That
          is what a to-do list is, and he is right that it is the useful one.
          The mark lives on the itinerary item, so it travels with the trip.
        */}
        {ticketTodos.length > 0 && (
          <div data-testid="ticket-todos" className="mt-4 rounded-2xl bg-[#f6f5ff] p-3">
            <div className="flex items-center gap-1.5 text-xs font-black text-[#5b3df5]">
              {/* 「安排的餐廳 有需要預約的 要放入行前規劃的待辦清單中」. */}
              <Ticket size={13} />{t('plan.bookAheadInItinerary')}
              <span className="ml-auto text-[10px] font-bold text-slate-400">
                {ticketTodos.filter(todo => bought.includes(todo.itemId)).length}/{ticketTodos.length}
              </span>
            </div>
            <ul className="mt-1.5 space-y-1.5">
              {ticketTodos.map(todo => {
                const done = bought.includes(todo.itemId);
                return (
                  <li key={todo.itemId} className="flex items-start gap-1.5 text-[11px] leading-4 text-slate-600">
                    {/*
                      Only where it can be written. A box that forgets is a box
                      that lies about what has been done.
                    */}
                    <button
                      type="button"
                      disabled={!onToggleTicketBought}
                      data-testid={`ticket-bought-${todo.itemId}`}
                      aria-label={t('plan.ticketBought', { name: todo.placeName })}
                      aria-pressed={done}
                      onClick={() => onToggleTicketBought?.(todo.itemId, !done)}
                      className={`mt-[1px] flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        done ? 'border-[#5b3df5] bg-[#5b3df5] text-white' : 'border-slate-300 bg-white'
                      }`}
                    >
                      {done && <Check size={11} strokeWidth={3} />}
                    </button>
                    <span className="min-w-0 flex-1">
                      <span className={done ? 'text-slate-400 line-through' : ''}>
                        {todo.date && <span className="text-slate-400">{todo.date.slice(5).replace('-', '/')} </span>}
                        <span className={`font-bold ${done ? 'text-slate-400' : 'text-[#11183d]'}`}>{todo.placeName}</span>
                      </span>
                      {!done && (todo.kind === 'booking' || todo.advanceBookingRequired) && (
                        <span className="ml-1 rounded bg-[#5b3df5] px-1 py-0.5 text-[9px] font-black text-white">
                          {/*
                            What the job actually is. Nobody is admitted to a
                            restaurant; they are expected.
                          */}
                          {todo.kind === 'booking' ? t('plan.needsBooking') : t('plan.needsAdvancePurchase')}
                        </span>
                      )}
                      {/*
                        The links, hidden once it is bought: a done row that
                        still offers 前往購票 is inviting a second purchase.

                        官方 first; the rest are searches and say so, which is
                        the whole licence for generating them — a search page
                        for a name cannot be wrong the way a product page can.
                      */}
                      {/*
                        「可以發包要求給別人」 — the same errand selection the
                        shopping to-dos use, on the one kind of chore that is
                        hardest to do from another country. See `ticketErrands`.
                      */}
                      {!done && onPublishServiceRequest && (
                        <button
                          type="button"
                          data-testid={`ticket-help-${todo.itemId}`}
                          onClick={() => toggleHelpTask(`${ERRAND_ID_PREFIX}${todo.itemId}`)}
                          className={`mt-1 inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[10px] font-black ${
                            selectedHelpTaskIds.includes(`${ERRAND_ID_PREFIX}${todo.itemId}`)
                              ? 'bg-blue-600 text-white'
                              : 'bg-blue-50 text-blue-700'
                          }`}
                        >
                          <Handshake size={11} />
                          {selectedHelpTaskIds.includes(`${ERRAND_ID_PREFIX}${todo.itemId}`) ? t('plan.addedToHelpTasks') : t('plan.findHelp')}
                        </button>
                      )}
                      {!done && (todo.bookingOptions || []).length > 0 && (
                        <span data-testid={`ticket-links-${todo.itemId}`} className="mt-1 flex flex-wrap gap-1">
                          {(todo.bookingOptions || []).map(option => (
                            <a
                              key={`${option.provider}-${option.url}`}
                              href={option.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="rounded-lg border border-violet-200 bg-white px-1.5 py-0.5 text-[10px] font-black text-[#5b3df5]"
                            >
                              {option.labelKey ? t(option.labelKey) : option.label}
                              {option.urlType === 'search' && <span className="font-bold text-slate-400">{t('plan.searchSuffix')}</span>}
                            </a>
                          ))}
                        </span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
            {/*
              The line that said 「打勾只記在這支手機上」 is gone, because it is no
              longer true: the tick is on the itinerary item now and travels
              with the trip. A caveat left standing after it stops applying is
              worse than never having written it.
            */}
          </div>
        )}
      </section>}

      {tripScope !== 'domestic' && <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600"><Receipt size={18} /></span>
            <div>
              <h2 className="text-base font-black text-[#11183d]">{t('plan.entryRules')}</h2>
              <p className="mt-0.5 text-xs text-slate-500">{t('plan.entryRulesBlurb')}</p>
              {/*
                When this was looked up, and a way to look it up again.

                Entry rules are kept once generated, and once a trip had any the
                panel showed only 收合 — so a checklist written against last
                year's K-ETA rules could not be refreshed from the screen at all.
                Nothing said how old it was either, so it read as current.
              */}
              {entryRules.length > 0 && lookedUpOn && (
                <p data-testid="entry-rules-age" className="mt-1 text-[11px] font-bold text-slate-400">
                  {t('plan.lookedUpOn', { date: lookedUpOn })}
                  <button
                    type="button"
                    disabled={researching}
                    onClick={async () => {
                      setResearching(true);
                      setResearchError('');
                      try {
                        await onResearchEntryRules();
                      } catch (error) {
                        setResearchError(travelRulesErrorMessage(error));
                      } finally {
                        setResearching(false);
                      }
                    }}
                    className="ml-2 font-black text-violet-600 disabled:opacity-40"
                  >
                    {researching ? t('plan.researching') : t('plan.researchAgain')}
                  </button>
                </p>
              )}
              {entryRules.length > 0 && researchError && (
                <p className="mt-1 text-[11px] font-bold text-rose-600">{researchError}</p>
              )}
            </div>
          </div>
          {entryRules.length > 0 && <button type="button" onClick={() => setShowAllRules(current => !current)} className="flex shrink-0 items-center gap-0.5 whitespace-nowrap text-xs font-black text-violet-600">{showAllRules ? t('home.collapse') : t('plan.seeFullRules')}<ChevronRight size={14} /></button>}
        </div>
        {entryRules.length === 0 ? (
          /* The lookup itself, here rather than behind a sheet somewhere else.
             Telling someone "fill in a destination and a passport" while the
             app knows both is a instruction where a button belongs. */
          <div className="rounded-2xl bg-slate-50 px-4 py-4">
            {/* Both fields edited in place. Sending someone to another screen
                to type one word, and to a sheet to pick from a list of one, is
                two interruptions for the two facts this card is about. */}
            <div className="grid grid-cols-2 gap-2">
              <label className="rounded-xl bg-white p-3 shadow-sm">
                <span className="block text-[10px] font-black text-slate-400">{t('plan.destination')}</span>
                {/* One value, and it is the country: the sub-line repeating a
                    country under a city was two answers to a question with
                    one. Typing a city still resolves to its country. */}
                <input
                  data-testid="entry-rules-destination"
                  value={lookupDestination}
                  onChange={event => onChangeDestination(event.target.value)}
                  placeholder={t('plan.destinationPlaceholder')}
                  className="mt-0.5 w-full bg-transparent text-sm font-black text-[#11183d] outline-none placeholder:font-bold placeholder:text-slate-300"
                />
                {/* What the lookup will actually be given, rather than which
                    internal field happened to hold it. */}
                <span className="mt-0.5 block truncate text-[11px] text-slate-400">{lookupDestination ? t('plan.willLookUp', { destination: lookupDestination }) : t('plan.enterCountryOrCity')}</span>
              </label>
              <label className="rounded-xl bg-white p-3 shadow-sm">
                <span className="block text-[10px] font-black text-slate-400">{t('plan.passport')}</span>
                {/* Every passport the app can look up, not only the ones already
                    saved: choosing one here is how a traveller gets their
                    first, without being sent to a sheet to create it. */}
                <select
                  value={passportCountryCode || ''}
                  onChange={event => onSelectPassportCountry(event.target.value)}
                  className="mt-0.5 w-full bg-transparent text-sm font-black text-[#11183d] outline-none"
                >
                  <option value="">{t('plan.choosePassport')}</option>
                  {PASSPORT_OPTIONS.map(option => (
                    <option key={option.countryCode} value={option.countryCode}>{option.passportLabel}</option>
                  ))}
                </select>
                <span className="mt-0.5 block truncate text-[11px] text-slate-400">{hasPassport ? t('plan.willUseThisPassport') : t('plan.choosePassportToLookUp')}</span>
                {/*
                  The same four states as the setup screen, from the same
                  module and the same computed prop. Two date comparisons
                  would be two answers, and the one that disagrees is the one
                  somebody reads two days before a flight.
                */}
                {hasPassport && (
                  <span
                    data-testid="plan-passport-expiry"
                    className={`mt-0.5 block truncate text-[11px] font-semibold ${
                      passportExpiryState === 'expired' || passportExpiryState === 'tight'
                        ? 'text-rose-600'
                        : 'text-slate-400'
                    }`}
                  >
                    {passportExpiryState === 'absent' || !passportExpiry
                      ? t('trips.setup.passportCheckExpiry')
                      : passportExpiryState === 'expired'
                        ? t('trips.setup.passportExpired', { date: passportExpiry })
                        : passportExpiryState === 'tight'
                          ? t('trips.setup.passportExpiryTight', { date: passportExpiry })
                          : t('trips.setup.passportExpiresOn', { date: passportExpiry })}
                  </span>
                )}
              </label>
            </div>
            {/*
              A lookup that has already run does not ask to be run again.

              A search returning no required formalities left this panel looking
              untouched — the full-width 查詢入境規定 call to action back on top
              of its own result, which sat underneath as 注意事項. Pressing it
              produced the same nothing, so the screen read as broken rather
              than as 「there is nothing you must do」.
            */}
            {alreadyLooked && (
              <p data-testid="entry-rules-empty" className="mt-3 rounded-xl bg-white px-3 py-2.5 text-xs font-bold leading-5 text-slate-600">
                {t('plan.noFormalitiesFound')}
              </p>
            )}
            <button
              type="button"
              data-testid="entry-rules-lookup"
              disabled={!lookupDestination || !hasPassport || researching}
              onClick={async () => {
                setResearching(true);
                setResearchError('');
                try {
                  await onResearchEntryRules();
                } catch (error) {
                  setResearchError(travelRulesErrorMessage(error));
                } finally {
                  setResearching(false);
                }
              }}
              className={alreadyLooked
                ? 'mt-2 flex min-h-11 w-full items-center justify-center rounded-2xl border border-slate-200 bg-white text-xs font-black text-slate-500 disabled:opacity-40'
                : 'mt-3 flex min-h-11 w-full items-center justify-center rounded-2xl bg-gradient-to-r from-blue-600 to-violet-600 text-sm font-black text-white disabled:opacity-40'}
            >
              {researching ? t('plan.researching') : alreadyLooked ? t('plan.researchAgain') : t('plan.lookUpEntryRules')}
            </button>
            {researchError && <p className="mt-2 text-xs font-bold text-rose-600">{researchError}</p>}
            {!hasPassport && <p className="mt-2 text-xs text-slate-500">{t('plan.choosePassportFirst')}</p>}
          </div>
        ) : (
          /* Laid out across rather than down: these are a handful of named
             formalities, and a row of tiles reads as "here is what this country
             asks of you" where a vertical checklist read as chores. Tapping one
             opens its detail underneath, so the tiles stay uniform. */
          <div className="-mx-1 flex gap-2.5 overflow-x-auto px-1 pb-1">
            {entryRules.map((task, index) => {
              const tone = RULE_TONES[index % RULE_TONES.length];
              const Icon = tone.icon;
              const isExpanded = expandedTaskId === task.id;
              return <button type="button" key={task.id} onClick={() => setExpandedTaskId(current => current === task.id ? null : task.id)} aria-expanded={isExpanded} className={`relative w-52 shrink-0 rounded-2xl border bg-white p-3 text-left transition ${isExpanded ? 'border-violet-300 ring-2 ring-violet-100' : 'border-slate-100'}`}>
                {/* Done is a mark added in the corner: the icon and the name say
                    which requirement this is, and both stay true afterwards. */}
                {task.isPurchased && <span aria-label={t('common.done')} className="absolute right-2 top-2 text-sm leading-none">✅</span>}
                <div className="flex items-start gap-2.5">
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tone.surface} ${tone.icon_color}`}><Icon size={18} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1">
                      <span className="min-w-0 flex-1 truncate text-sm font-black text-[#11183d]">{ruleLabels.parts[index] || task.name}</span>
                      {!task.isPurchased && <ChevronRight size={14} className="shrink-0 text-slate-300" />}
                    </span>
                    <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400">
                      {/*
                        Which of these you actually have to do.

                        「入境規定 必要的只有我的打勾項」 — K-ETA, Q-Code, the customs
                        form and the arrival card sat in one flat run of chores,
                        and only the last was required of them. Ranking it was
                        left to the traveller, two days before flying.
                      */}
                      {task.travelRuleNecessity === 'required' && (
                        <span data-testid={`necessity-${task.id}`} className="shrink-0 rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-black text-rose-700">{t('plan.necessityRequired')}</span>
                      )}
                      {task.travelRuleNecessity === 'recommended' && (
                        <span data-testid={`necessity-${task.id}`} className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-black text-slate-500">{t('plan.necessityRecommended')}</span>
                      )}
                      {task.travelRuleNecessity === 'optional' && (
                        <span data-testid={`necessity-${task.id}`} className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-black text-slate-400">{t('plan.necessityOptional')}</span>
                      )}
                      <span className="min-w-0 truncate">{task.timingText || t('plan.beforeArrival')}</span>
                    </span>
                  </span>
                </div>
                <p className="mt-2.5 truncate text-[11px] leading-4 text-slate-400">{RULE_SUMMARIES[task.travelRuleActionType ?? 'other'] ?? RULE_SUMMARIES.other}</p>
              </button>;
            })}
          </div>
        )}
        {(expandedTask || showAllRules) && (
          <div className="mt-3 space-y-2">
            {/* entryRules, not every travel-rule task: 護照效期 lives in 注意事項
                and 查看完整規定 was pulling it back in, so it appeared twice on
                the same screen. */}
            {(showAllRules ? entryRules : expandedTask && entryRules.includes(expandedTask) ? [expandedTask] : []).map(ruleTask => {
              const ruleLink = officialLinkFor(ruleTask, destinationCountry || destination);
              return <div key={ruleTask.id} className="rounded-2xl border border-violet-100 bg-violet-50/60 px-4 py-3 text-xs text-slate-600">
                <div className="mb-1.5 flex items-start justify-between gap-3">
                  <p className="text-sm font-black text-[#11183d]">{ruleTask.name}</p>
                  {/* Completion lives here rather than on the tile: the tiles
                      are a statement of what the country requires, and a row of
                      checkboxes turned that back into a chore list. */}
                  <button type="button" onClick={() => onTogglePreparationItem(ruleTask.id)} className="flex shrink-0 items-center gap-1 text-[11px] font-black text-slate-500">
                    {ruleTask.isPurchased ? <CheckCircle2 size={16} className="text-emerald-500" /> : <Circle size={16} className="text-amber-500" />}
                    {ruleTask.isPurchased ? t('plan.completed') : t('plan.markDone')}
                  </button>
                </div>
                {/*
                  「這些資訊不能用條列式 1.2.3 重點說明就好嗎」, then 「只能三句」.

                  The rules arrive as preparation items, so the paragraph is
                  split here into at most three points. An earlier attempt at
                  this edited EntryRequirementsChecklist.tsx, which nothing
                  imports — the test passed and the screen did not change.
                */}
                {(() => {
                  const points = entryPoints({ description: ruleTask.description });
                  if (points.length === 0) return null;
                  return worthListing(points)
                    ? <ol className="list-decimal space-y-1 pl-4 leading-5 marker:font-black marker:text-violet-500">
                        {points.map((point, index) => <li key={index}>{point}</li>)}
                      </ol>
                    : <p className="leading-5">{points[0]}</p>;
                })()}
                {ruleTask.description && isGuidanceOutdated(ruleTask.description, tripStartDate) && (
                  /* The text is not wrong, it is out of date — which reads the
                     same until you check the year. Say so and point at the
                     official page; claiming what the rule is now would be
                     inventing an answer nobody has checked. */
                  <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-bold leading-4 text-amber-700">
                    {t('plan.deadlineMayBeStale')}
                  </p>
                )}
                {/* The tile above already carries the timing; a boxed copy of
                    it under every card made five purple blocks that all say
                    something the reader just read. */}
                {ruleLink && <a href={ruleLink.url} target="_blank" rel="noreferrer noopener" className="mt-3 flex min-h-11 items-center justify-between gap-2 rounded-xl bg-white px-3 py-2.5 text-xs font-black text-violet-700 ring-1 ring-violet-100"><span className="min-w-0 truncate">{ruleLink.label}</span><ExternalLink size={15} className="shrink-0" /></a>}
              </div>;
            })}
          </div>
        )}
      </section>}

      {tripScope !== 'domestic' && (advisoryTasks.length > 0 || (entrySummary && entryRules.length === 0)) && (
        /* Sits under the formalities it qualifies: these are the conditions and
           limits attached to them, not separate advice. */
        <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm">
          <h2 className="mb-3 flex items-center gap-2 font-black"><AlertTriangle size={18} className="text-amber-500" />{t('plan.cautions')}</h2>
          <div className="space-y-2.5">
            {advisoryTasks.map(task => {
              const taskLink = officialLinkFor(task, destinationCountry || destination);
              return <div key={task.id} className="rounded-2xl bg-amber-50/70 px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-black text-[#11183d]">{task.name}</p>
                  <button type="button" onClick={() => onTogglePreparationItem(task.id)} className="flex shrink-0 items-center gap-1 text-[11px] font-black text-slate-500">
                    {task.isPurchased ? <CheckCircle2 size={16} className="text-emerald-500" /> : <Circle size={16} className="text-amber-500" />}
                    {task.isPurchased ? t('plan.confirmed') : t('plan.markConfirmed')}
                  </button>
                </div>
                {task.description && <p className="mt-1 text-xs leading-5 text-slate-600">{task.description}</p>}
                {taskLink && <a href={taskLink.url} target="_blank" rel="noreferrer noopener" className="mt-2.5 flex min-h-11 items-center justify-between gap-2 rounded-xl bg-white px-3 py-2.5 text-xs font-black text-violet-700 ring-1 ring-violet-100"><span className="min-w-0 truncate">{taskLink.label}</span><ExternalLink size={15} className="shrink-0" /></a>}
              </div>;
            })}
            {entrySummary && entryRules.length === 0 && (
              <p className="whitespace-pre-line rounded-2xl bg-amber-50/70 px-4 py-3 text-xs leading-5 text-slate-600">{entrySummary}</p>
            )}
          </div>
          {entrySources.length > 0 && (
            <div className="mt-3 space-y-1.5">
              {entrySources.slice(0, 3).map(source => (
                <a key={source.url} href={source.url} target="_blank" rel="noreferrer noopener" className="flex min-h-11 items-center justify-between gap-2 rounded-xl bg-white px-3 py-2.5 text-xs font-black text-violet-700 ring-1 ring-violet-100">
                  <span className="min-w-0 truncate">{source.publisher || source.title}</span>
                  <ExternalLink size={15} className="shrink-0" />
                </a>
              ))}
            </div>
          )}
          {travelRules?.disclaimer && <p className="mt-3 text-[11px] leading-4 text-slate-400">{travelRules.disclaimer}</p>}
        </section>
      )}

      {ownTasks.length > 0 && (
        /* The traveller's own list, kept apart from what the country requires.
           Vertical, because this one genuinely is a list of chores. */
        <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm">
          {/* Still here once the trip starts: 「查詢雪具租借」 is needed on
              the day you land, and hiding the list at departure loses the one
              thing on it that was never about departure. */}
          <h2 className="mb-3 flex items-center gap-2 font-black"><CheckCircle2 size={18} className="text-violet-600" />{planOnly ? t('plan.todoBeforeTrip') : t('plan.todo')}</h2>
          <div className="space-y-2">
            {ownTasks.map(task => {
              const links = todoLinksFor({
                taskName: task.name,
                destination: planningDestination(destination, destinationCountry),
                posts: communityPosts,
              });
              return (
              <div key={task.id} className="rounded-2xl border border-slate-100 bg-white">
                <div className="flex min-h-12 items-center gap-3 px-3 py-3">
                  <button type="button" onClick={() => onTogglePreparationItem(task.id)} aria-label={task.isPurchased ? t('plan.markNotDone', { name: task.name }) : t('plan.markDoneNamed', { name: task.name })} className="shrink-0 rounded-full focus:outline-none focus:ring-2 focus:ring-violet-200">
                    {task.isPurchased ? <CheckCircle2 size={20} className="text-emerald-500" /> : <Circle size={20} className="text-amber-500" />}
                  </button>
                  <span className="min-w-0 flex-1">
                    <span className={`block text-sm font-bold ${task.isPurchased ? 'text-slate-500 line-through' : 'text-slate-800'}`}>{task.name}</span>
                    {task.description && <span className="mt-1 block text-xs leading-5 text-slate-500">{task.description}</span>}
                  </span>
                </div>
                {/* Somewhere to go from the task: the name is the answer to
                    "where", and without this the reader retypes it into a
                    search box. The map link is built from those same words, so
                    it always resolves; a post is offered only when it clearly
                    concerns the same thing. */}
                {links && (
                  <div className="flex flex-wrap gap-2 border-t border-slate-100 px-3 py-2.5">
                    <a href={links.mapsUrl} target="_blank" rel="noreferrer noopener" className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-slate-50 px-2.5 text-[11px] font-black text-slate-600">
                      <MapPinned size={12} />{t('plan.seeOnMap')}
                    </a>
                    {taskVenues[task.name]?.websiteUrl && (
                      <a href={taskVenues[task.name]!.websiteUrl} target="_blank" rel="noreferrer noopener" className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-emerald-50 px-2.5 text-[11px] font-black text-emerald-700">
                        <ExternalLink size={12} />{t('plan.bookOnOfficialSite')}
                      </a>
                    )}
                    {onPublishServiceRequest && helpEligibleIds.has(task.id) && (
                      /* Some to-dos end at a Japanese-only booking form or a
                         phone number. Selecting rather than publishing: three
                         related chores are one errand for one person, and
                         sending them separately asks three people to learn the
                         same context. */
                      <button type="button" onClick={() => toggleHelpTask(task.id)} className={`inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-[11px] font-black ${selectedHelpTaskIds.includes(task.id) ? 'bg-blue-600 text-white' : 'bg-blue-50 text-blue-700'}`}>
                        <Handshake size={12} />{selectedHelpTaskIds.includes(task.id) ? t('plan.addedToHelpTasks') : t('plan.addToHelpTasks')}
                      </button>
                    )}
                    {links.relatedPost && (
                      <button type="button" onClick={() => onOpenPost(links.relatedPost!.id)} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-violet-50 px-2.5 text-[11px] font-black text-violet-700">
                        <Compass size={12} />{t('plan.travellerShared', { title: links.relatedPost.title.slice(0, 12) })}
                      </button>
                    )}
                  </div>
                )}
              </div>
              );
            })}
          </div>
        </section>
      )}

      {tripScope !== 'domestic' && power && (
        /* Above the crowd-sourced tips and below the official rules, because
           it is neither: nobody can waive it and nobody had to find it out.

           Gated like its two siblings above: a traveller going to 新莊 from
           新莊 already owns the sockets. `undefined` is not domestic, so every
           trip created before 國內／國外 existed keeps the card. */
        <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm">
          <h2 className="mb-1 flex items-center gap-2 font-black">
            <Plug size={18} className="text-amber-500" />{t('plan.powerAndPlugs')}
          </h2>
          <p className="mb-3 text-xs leading-5 text-slate-500">
            {t('plan.plugBlurb', { destination: lookupDestination })}
          </p>
          <div className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
            {/*
              The shapes first.

              「另外要附圖片」 — 「A/B 型插座」 is an answer for somebody who already
              knows the letters, and almost nobody does. The question is whether
              a plug goes in a hole, which is a question about a shape.
            */}
            <div data-testid="power-plugs" className="flex flex-wrap items-center gap-3">
              {power.plugs.map(plug => (
                <span key={plug} className="flex flex-col items-center gap-1">
                  <PlugTypeIcon type={plug} />
                  <span className="text-[10px] font-black text-slate-500">{t('plan.plugType', { plug })}</span>
                </span>
              ))}
            </div>
            <span data-testid="power-headline" className="mt-3 block text-lg font-black text-[#11183d]">
              {powerHeadline(power)}
            </span>
            <ul data-testid="power-advice" className="mt-2 space-y-2">
              {powerAdviceLines(power).map(line => (
                <li key={line.key} className="text-xs leading-5 text-slate-600">
                  {t(line.key, interpolationFor(line.params, t))}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {localTips.length > 0 && (
        /* Between the official checklist and the AI assistant on purpose: this
           is what other travellers tell you, which is neither a requirement nor
           a guess. */
        <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm">
          <h2 className="mb-1 flex items-center gap-2 font-black"><Lightbulb size={18} className="text-amber-500" />{t('plan.localTips')}</h2>
          <p className="mb-3 text-xs leading-5 text-slate-500">{t('plan.localTipsBlurb', { destination: destinationCountry || destination })}</p>
          {/* A table: the kind in a narrow left column, the advice on the right.
              Scanning for "what do I need an app for" should not mean reading
              every card. */}
          <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-100">
            {localTips.map(tip => (
              <div key={tip.titleKey} className="flex gap-3 bg-white px-3 py-3">
                <div className="w-14 shrink-0 pt-0.5">
                  <span className="text-[10px] font-black text-slate-400">{t(TIP_LABELS[tip.kind])}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-slate-800">{t(tip.titleKey)}</span>
                  <p className="mt-1 text-xs leading-5 text-slate-500">{t(tip.detailKey)}</p>
                  {tip.link && (
                    <a
                      href={tip.link.url}
                      target={tip.link.appUrl ? undefined : '_blank'}
                      rel="noreferrer noopener"
                      onClick={event => {
                        // Only intercepted when this tip names an app. The
                        // href stays the real page so a long-press, a copied
                        // link and a browser with JS off all still work.
                        if (!tip.link?.appUrl) return;
                        event.preventDefault();
                        openAppWithFallback(tip.link.appUrl, tip.link.url, browserLaunchEnvironment());
                      }}
                      className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-xs font-black text-violet-700"
                    >
                      {t(tip.link.labelKey)}
                      {tip.link.appUrl ? <ArrowUpRight size={14} /> : <ExternalLink size={14} />}
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {highlights.length > 0 && (
        /* Counted, not generated: these are posts people actually kept
           something from, so the list can be shown before anyone asks and
           without an AI call that might be wrong about what exists. */
        <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm">
          <h2 className="mb-1 flex items-center gap-2 font-black"><Compass size={18} className="text-violet-600" />{t('plan.recentRecommendations')}</h2>
          <p className="mb-3 text-xs text-slate-500">{askedTopic ? t('plan.communityOnTopic', { topic: askedTopic.slice(0, 12) }) : t('plan.communityOnDestination', { place: planningDestination(destination, destinationCountry) })}</p>
          <div className="space-y-2">
            {highlights.map(({ post, savers }) => (
              <button key={post.id} type="button" onClick={() => onOpenPost(post.id)} className="flex w-full items-center gap-3 rounded-2xl border border-slate-100 bg-white p-3 text-left">
                {post.coverImage && <img src={post.coverImage} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-black text-[#11183d]">{post.title}</span>
                  <span className="mt-0.5 block truncate text-[11px] text-slate-400">
                    {placeWhereLabel(post.country, post.city)}
                    {savers > 0 ? t('plan.saverCount', { count: savers }) : ''}
                  </span>
                </span>
                <ChevronRight size={15} className="shrink-0 text-slate-300" />
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="rounded-3xl border border-violet-100 bg-gradient-to-br from-white to-violet-50 p-5 shadow-sm">
        <div className="mb-1 flex items-center gap-2 font-black"><Sparkles size={18} className="text-violet-600" />{t('plan.aiDecideTitle')}</div>
        <p className="mb-3 text-xs leading-5 text-slate-500">{t('plan.aiDecideBlurb')}</p>

        {/*
          What is already being sent, shown.

          「需求表單填完要被帶入進去」 — said about a screen where it already was.
          The brief goes into the prompt and nowhere else, so from the outside
          it is indistinguishable from not being carried at all, and a thing
          that cannot be seen cannot be trusted.

          Chips rather than the sentence: 「還是很長」 was said twice tonight,
          about a different screen, for the same reason.
        */}
        {briefChips.length > 0 ? (
          <div data-testid="plan-brief-chips" className="mb-3 rounded-2xl bg-violet-50/70 px-3 py-2.5">
            <p className="text-[11px] font-black text-violet-700">{t('plan.willTellAi')}</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {briefChips.map(chip => (
                <span key={chip} className="rounded-lg bg-white px-2 py-1 text-[11px] font-bold text-slate-600 ring-1 ring-violet-100">
                  {chip}
                </span>
              ))}
            </div>
          </div>
        ) : (
          /* Said plainly rather than left blank: a trip created before the
             form existed carries nothing, and silence here looks the same as
             a brief that was carried. */
          <p data-testid="plan-brief-empty" className="mb-3 rounded-2xl bg-slate-50 px-3 py-2.5 text-[11px] leading-4 text-slate-500">
            {t('plan.noBriefYet')}
          </p>
        )}

        {/*
          The contradiction, named on the screen that caused it.

          「有一個問題點：我的標題是沖繩」. Shown above the box rather than inside
          the flight card, because this is where the consequence lands: the
          planner is not being told about these flights, and somebody who
          cannot see why would only notice that its plans ignore their
          arrival time.
        */}
        {contradictions.length > 0 && (
          <div data-testid="plan-anchor-contradictions" className="mb-3 rounded-2xl bg-amber-50 px-3 py-2.5">
            <p className="text-[11px] font-black text-amber-800">{t('plan.flightsMismatch')}</p>
            <ul className="mt-1.5 space-y-1">
              {contradictions.map(item => (
                <li key={`${item.anchorId}-${item.kind}`} className="text-[11px] leading-4 text-amber-800">
                  {item.message}
                </li>
              ))}
            </ul>
            <p className="mt-1.5 text-[11px] leading-4 text-amber-700">
              {t('plan.flightsMismatchBlurb')}
            </p>
          </div>
        )}

        <form onSubmit={handleGenerate} className="space-y-2">
          <textarea value={prompt} onChange={event => setPrompt(event.target.value)} rows={3} placeholder={t('plan.askPlaceholder')} className="w-full resize-none rounded-2xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-800 outline-none transition focus:border-violet-300 focus:ring-2 focus:ring-violet-100" />

          {/*
            The questions, with answers to tap.

            「這些疑問應該是需要獲得答案的 目前只變成可以點擊勾選的按鈕 應該是要
              產出能回答的選項讓用戶來點選 協助AI 了解用戶的需求」.

            The first version made the question itself the button, so ticking
            「開車是哪幾天？」 sent that question to the model — which is the one
            asking. The traveller had done something that looked like
            answering and the planner learned nothing.

            So the question is a heading now and only answers are tappable.
            Multi-select across every question (「提示詞應該要多選的 可以讓用戶選
            很多」), and they stay on screen while typing: 「這些要存在 即使你有其他
            的提示詞出現」.
          */}
          {promptQuestions.length > 0 && (
            <div data-testid="plan-prompt-questions" className="space-y-2.5 rounded-2xl bg-slate-50/80 px-3 py-3">
              <p className="text-[11px] font-black text-slate-500">{t('plan.answerForAccuracy')}</p>
              {promptQuestions.map(item => (
                <div key={item.id} data-testid={`plan-question-${item.id}`}>
                  <p className="text-[11px] font-black text-slate-700">{item.question}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {item.options.map(option => {
                      const on = picked.includes(option);
                      return (
                        <button
                          key={option}
                          type="button"
                          aria-pressed={on}
                          onClick={() => togglePick(option)}
                          className={`min-h-9 rounded-xl border px-2.5 text-[11px] font-bold ${
                            on
                              ? 'border-violet-500 bg-violet-600 text-white'
                              : 'border-violet-200 bg-white text-violet-700'
                          }`}
                        >
                          {on ? '✓ ' : ''}{option}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
          <button type="submit" disabled={!askText || isGenerating} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 to-violet-600 px-4 text-sm font-black text-white shadow-lg shadow-violet-500/20 transition disabled:cursor-not-allowed disabled:opacity-50">{isGenerating ? t('plan.thinkingUpPlans') : t('plan.askAiForPlans')}<ArrowRight size={16} /></button>
        </form>

        {/*
          What the trip still needs, said without standing in the way.

          「不要拿機票或飯店上傳當門檻」. This block used to REPLACE the question
          box: no flight on file meant no planning at all. The earlier ask was
          for a gate — 「要他們先傳航班與住宿資訊」 — and the reasoning held for
          an itinerary that has to fit around a landing time.

          It does not hold for the question itself. Planning a day in a city
          is answerable without a flight number, and a traveller who has not
          booked yet is exactly the one asking.

          Keeping it named but first was not enough: 「還是一樣問我機票」. A
          demand does not stop reading as a demand because the box under it
          happens to work — it was the first thing on the card, in the loudest
          weight on the screen. So it sits BELOW the question now, in the
          quiet styling of a suggestion, and the copy no longer says 先 or
          「才能」. What the planner is not told stays visible either way:
          `anchorsBrief` only carries anchors that exist.
        */}
        {missing.length > 0 && (
          <div data-testid="plan-anchors-required" className="mt-3 rounded-2xl border border-slate-100 bg-slate-50/70 px-4 py-3.5 text-center">
            <p className="text-xs font-black text-slate-600">
              {t('plan.fillInFirst', { items: missing.map(item => t(ANCHOR_LABEL[item])).join(t('plan.and')) })}
            </p>
            <p className="mt-1.5 text-[11px] leading-5 text-slate-500">
              {t('plan.anchorsNeededBlurb')}
            </p>

            {/*
              The fast way first. A screenshot of the booking is the whole of
              what is being asked for, and typing it in is the fallback for
              when the picture cannot be read — so the picture gets the button
              and the form gets a line of text under it.
            */}
            {screenshotIntake}

            {onAddAnchors && (
              <button
                type="button"
                data-testid="plan-anchors-cta"
                onClick={onAddAnchors}
                className="mt-3 inline-flex min-h-11 items-center justify-center gap-1.5 text-xs font-black text-violet-700 underline underline-offset-4"
              >
                {t('plan.fillInByHand', { items: missing.map(item => t(ANCHOR_LABEL[item])).join(t('plan.and')) })}<ArrowRight size={14} />
              </button>
            )}
          </div>
        )}

        {/*
          The information is already on their phone.

          「旅行靈感的截圖、租車或是訂了什麼旅遊票的截圖都可以上傳上來 協助安排
            行程」 — under the box once the trip can be planned, because by then
          it is how the car hire, the tickets and the saved places arrive.
          While the gate is up it sits inside the gate instead; see
          `screenshotIntake`.
        */}
        {missing.length === 0 && screenshotIntake}

        {onRequestHumanHelp && (
          <button type="button" onClick={() => onRequestHumanHelp({ topic: prompt.trim() || t('plan.defaultHelpTopic'), destination: planningDestination(destination, destinationCountry) })} className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-blue-200 bg-white px-4 text-sm font-black text-blue-700">
            <Handshake size={16} />{t('plan.needHumanHelp')}
          </button>
        )}
        <ActivityPlanCards
          intro={planIntro}
          options={planOptions}
          grounded={planGrounded}
          ungroundedReason={planUngroundedReason}
          sources={planSources}
          days={planDays}
          onSelect={plan => onPlanOptionSelected?.(planRequestId, plan, planOptions)}
          onDismiss={plan => {
            onPlanOptionDismissed?.(planRequestId, plan, planOptions);
            setPlanOptions(current => current.filter(option => option.id !== plan.id));
          }}
          onAddToItinerary={(plan, items) => {
            onApplyPlanOption?.(items);
            onPlanAddedToItinerary?.(planRequestId, plan, planOptions, items.map(item => item.id));
          }}
          onRequestHelp={taskName => onRequestHumanHelp?.({ topic: taskName, destination: planningDestination(destination, destinationCountry) })}
          onAddPreparation={onAddPreparationItems}
          tripStartDate={tripStartDate}
          onRevise={handleRevisePlan}
          isRevising={isRevisingPlan}
          onRestoreOriginal={original => setPlanOptions(current => current.map(option => (
            option.id === original.id ? original : option
          )))}
        />
        {planError && <p className="mt-3 rounded-2xl bg-amber-50 px-3 py-3 text-xs text-slate-600">{planError}</p>}
        {isGenerating && <p className="mt-3 rounded-2xl bg-white/70 px-3 py-3 text-sm text-slate-500">{t('plan.researchingPlans')}</p>}
      </section>

      {planOnly && <>
      <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-black"><Compass size={18} className="text-violet-600" />{t('plan.savedInspiration')}</h2>
          <button onClick={onExploreInspiration} className="text-xs font-black text-violet-600">{t('plan.exploreInspiration')}</button>
        </div>
        <div className="rounded-2xl bg-slate-50 px-4 py-4 text-sm text-slate-500">{t('plan.noSavedInspiration')}</div>
      </section>

      <section className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm">
        <h2 className="mb-4 font-black">{t('plan.quickOverview')}</h2>
        <div className="grid grid-cols-2 gap-3 text-center sm:grid-cols-4">
          {/*
            Each tile carries a stable key as well as its label. The member
            tile used to be identified by comparing the rendered label against
            '旅行成員' — display text deciding behaviour, which stops being
            true the moment the label is translated.
          */}
          {([
            ['dates', CalendarDays, dateRange || t('plan.notSet'), t('plan.tileDates')],
            ['items', MapPinned, t('plan.itemCount', { count: itinerary.length }), t('plan.tileItems')],
            ['members', Users, t('plan.peopleCount', { count: companionCount + 1 }), t('plan.tileMembers')],
            ['spend', ShoppingBag, `NT$ ${Math.round(total).toLocaleString()}`, t('plan.tileRecordedSpend')],
          ] as const).map(([key, Icon, value, label]) => {
            // The member count opens the list. Everything else here is a figure;
            // this one is a question — who is on this trip, and are they in.
            const opensMembers = key === 'members' && Boolean(onManageMembers);
            const body = (
              <>
                <div className="mx-auto mb-2 flex h-8 w-8 items-center justify-center rounded-xl bg-white text-violet-600">{React.createElement(Icon as React.ElementType, { size: 17 })}</div>
                <div className="truncate text-sm font-black">{value as string}</div>
                <div className="mt-1 text-[10px] font-bold text-slate-400">{label as string}{opensMembers ? ' ›' : ''}</div>
              </>
            );
            return opensMembers ? (
              <button key={key} type="button" onClick={onManageMembers} aria-label={t('plan.viewMembers')} className="rounded-2xl bg-slate-50 p-3 text-center transition hover:bg-violet-50">
                {body}
              </button>
            ) : (
              <div key={key} className="rounded-2xl bg-slate-50 p-3">{body}</div>
            );
          })}
        </div>
      </section>

      <section className="flex items-center justify-between gap-4 rounded-3xl bg-violet-50 p-4">
        <div><div className="font-black">{t('plan.tripStartingSoon')}</div><div className="mt-1 text-xs text-slate-500">{t('plan.tripStartingSoonBlurb')}</div></div>
        <button onClick={onEnterTripMode} className="flex min-h-12 shrink-0 items-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 to-violet-600 px-5 text-sm font-black text-white shadow-lg shadow-violet-500/20">{t('plan.enterTripMode')}<ArrowRight size={17} /></button>
      </section>
      </>}

      {/*
        Hidden while the sheet it opens is open.

        「太滿版了」 — the standing bar sat over the sheet's own footer, offering
         整理成協助需求 a second time on top of the form that button had just
        opened. One of them is the way forward; two is a question about which.
      */}
      {onPublishServiceRequest && selectedHelpTaskIds.length > 0 && !isPublishingHelp && (
        /* A standing selection, not an action: the traveller keeps browsing the
           list and publishes once, when the set is right. */
        <div className="fixed bottom-24 left-1/2 z-40 w-[calc(100%-2rem)] -translate-x-1/2 md:max-w-xl">
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#11183d] px-4 py-3 shadow-xl">
            <div className="min-w-0">
              <div className="text-xs font-black text-white">{t('plan.selectedCount', { count: selectedHelpTaskIds.length })}</div>
              <button type="button" onClick={() => setSelectedHelpTaskIds([])} className="text-[11px] font-bold text-slate-300">
                {t('plan.clear')}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setIsPublishingHelp(true)}
              className="shrink-0 rounded-xl bg-blue-500 px-4 py-2.5 text-xs font-black text-white"
            >
              {t('plan.buildHelpRequest')}
            </button>
          </div>
        </div>
      )}

      {onPublishServiceRequest && isPublishingHelp && (
        <ServiceRequestSheet
          tasks={helpEligibleTasks}
          selectedTaskIds={selectedHelpTaskIds}
          onToggleTask={toggleHelpTask}
          proposal={bundleProposal}
          onAcceptProposal={proposal => setSelectedHelpTaskIds(proposal.taskIds)}
          destinationCountry={destinationCountry || destination}
          tripStartDate={tripStartDate}
          onClose={() => setIsPublishingHelp(false)}
          onPublish={draft => {
            onPublishServiceRequest(draft);
            setIsPublishingHelp(false);
            setSelectedHelpTaskIds([]);
          }}
        />
      )}
    </div>
  );
};

export default TripPlanOverview;

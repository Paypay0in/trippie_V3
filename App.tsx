import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { isCheckInItem } from "./services/stayItemTitles";
import { OVERLAY } from './constants/layers';
import { motion, AnimatePresence } from "motion/react";
import {
  Phase,
  Expense,
  Category,
  Trip,
  PaymentMethod,
  Companion,
  TripMember,
  ShoppingItem,
  TaxRule,
  VisaInfo,
  PublicTrip,
  UserProfile,
  TravelBook,
  ItineraryItem,
  MarketplaceService,
  ServiceRequest,
  InboxMessage,
  FlightAnchor,
  TripFlightMode,
  SavedInspiration,
  PassportProfile,
  TravelRules,
  EntryActionableItem,
  CommunityPost,
  PostComment,
  PostSlice,
  SavedCollection,
  SavedCollectionItem,
  SavedTravelInspiration,
  AuthStatus,
  SettlementBatch,
  FrozenSettlementResult,
  ExpenseProposal,
  PublicProfileCounts,
  PublishedTrip,
  PublishedTripCard,
  PublishedTripStop,
} from "./types";
import {
  fetchTaxRefundRules,
  lastExpenseIntakeFailure,
  parseImageExpenseWithGemini,
  generateTravelBook,
  extractItineraryFromExpenses,
  recommendTrips,
  findCheapestTimes,
} from "./services/geminiService";
import { CATEGORIES_BY_PHASE, COMMON_CURRENCIES } from "./constants";
import PhaseSelector from "./components/PhaseSelector";
import ExpenseForm from "./components/ExpenseForm";
import { useTripSync } from "./hooks/useTripSync";
import { createInviteLink, inviteLinkFor } from "./services/tripInvites";
import { inviteFailureMessage } from "./services/inviteFailure";
import { applicableBroadcastFields, cloudOwnsSharedState } from "./services/sharedStateOwnership";
import { createSharedTripBroadcastState, optionalBroadcastList } from "./services/sharedTripBroadcast";
import JoinTripSheet, {
  OPEN_SIGN_IN_EVENT,
  clearJoinedTripId,
  readJoinedTripId,
} from "./components/JoinTripSheet";
import {
  localToday,
  phaseForDate,
  returnLandingDate,
} from "./services/tripPhaseByDate";
import { findDuplicateRefund, REFUND_DESCRIPTION } from "./services/refundSettlement";
import { settlementExpensesFor } from "./services/settlementScope";
import {
  loadDismissedDuplicates,
  rememberDismissed,
  stillWorthAsking,
} from "./services/dismissedDuplicates";
import { PASSPORT_OPTIONS } from "./services/passportOptions";
import { countSaversForPost, saverCountsByPost } from "./services/postSaveCounts";
import {
  deleteComment as deleteRemoteComment,
  deleteCommunityPost as deleteRemotePost,
  fetchComments,
  fetchCommunityPosts,
  pushComment,
  pushCommunityPost,
} from "./services/communitySync";
import { isPushablePost } from "./services/communitySyncMapping";
import {
  buildComment,
  commentsForPost,
  commentCounts,
  loadPostComments,
  savePostComments,
} from "./services/postComments";
import {
  CustomCategories,
  addCustomCategory,
  loadCustomCategories,
  removeCustomCategory,
  saveCustomCategories,
} from "./services/customCategories";
import { adoptCategoriesFromLedger } from "./services/customCategoriesFromLedger";
import {
  DisputeNotice,
  disputeNoticesFor,
  loadSeenNotices,
  saveSeenNotices,
  unseenNotices,
} from "./services/disputeInbox";
import DisputeNoticeBanner from "./components/DisputeNoticeBanner";
import {
  CustomCategoryRefundability,
  decideCustomCategory,
  loadRefundableCustomCategories,
  saveRefundableCustomCategories,
} from "./services/refundableCustomCategories";
import {
  destinationLabel,
  detectDestinationFromTripName,
} from "./services/destinationFromTripName";
import { deleteTripRow, fetchMyTrips, isSyncAvailable, removeTripMember } from "./services/tripSync";
import { RecoverableTrip, recoverableTrips } from "./services/recoverableTrips";
import {
  declinedRecoveryIds,
  forgetDeclinedRecovery,
  rememberDeclinedRecovery,
} from "./services/declinedRecoveries";
import { IdentityDrift, identityDrift } from "./services/tripIdentityDrift";
import {
  StatedVisits,
  loadStatedVisits,
  saveStatedVisits,
  toggleStatedVisit,
} from "./services/statedVisits";
import { EmptiedSlots, loadEmptiedSlots, saveEmptiedSlots, toggleEmptied } from "./services/emptiedSlots";
import { StatedRatings, loadStatedRatings, saveStatedRatings, setStatedRating, withStatedRatings } from "./services/statedRatings";
import { strandedLocalTripEscape } from "./services/strandedLocalTrip";
import { isOwnerIdentity } from "./services/memberIdentity";
import { filterOutstandingExpenses } from "./services/settlementConsumption";
import {
  migrateLegacyExpenses,
  ownerMemberIdForTrip,
} from "./services/expenseMigration";
import {
  canEditExpense,
  isExpenseCreator,
  resolveExpenseDeleteRequest,
} from "./services/expensePermissions";
import {
  approveDisputeProposal,
  buildExpenseProposal,
  canRaiseDispute,
  raiseDispute,
  resolveDispute,
  revertDisputeProposal,
  withdrawDispute,
} from "./services/expenseDisputes";
import {
  buildTripRoster,
  memberNameById,
  ownerUserIdFor,
  resolveViewer,
} from "./services/tripRoster";
import { selectSpendingExpenses } from "./services/spendingLedger";
import ExpenseList from "./components/ExpenseList";
import DeleteExpenseConfirmModal from "./components/DeleteExpenseConfirmModal";
import DevViewerSwitcher from "./components/DevViewerSwitcher";
import ConfirmDialog, { ConfirmRequest } from "./components/ConfirmDialog";
import ExpenseDisputeModal from "./components/ExpenseDisputeModal";
import Dashboard from "./components/Dashboard";
import SettlementFlow from "./components/SettlementFlow";
import WalletPhaseSelector, {
  WalletPhase,
} from "./components/WalletPhaseSelector";
import WalletPreScreen from "./components/WalletPreScreen";
import WalletReturnScreen from "./components/WalletReturnScreen";
import RefundSettlementModal from "./components/RefundSettlementModal";
import PreTripChecklist from "./components/PreTripChecklist";
import PostTripChecklist from "./components/PostTripChecklist";
import ShoppingListPanel from "./components/ShoppingListPanel";
import { mergeShoppingItems } from "./services/shoppingFromScreenshots";
import TripSummaryModal from "./components/TripSummaryModal";
import CompanionsModal from "./components/CompanionsModal";
import CountrySettingsModal from "./components/CountrySettingsModal";
import TravelIdentityModal from "./components/TravelIdentityModal";
import TripSelectionScreen from "./components/TripSelectionScreen";
import VisaCheckModal from "./components/VisaCheckModal";
import CommunityFeed from "./components/CommunityFeed";
import { RECEIPT_SCAN_OPTIONS, readAndDownscale } from "./services/postPhotos";
import {
  phaseForExpenseDate,
  refileExpensePhasesByDate,
} from "./services/expensePhaseForDate";
import DuplicateReceiptPrompt from "./components/DuplicateReceiptPrompt";
import {
  DuplicatePair,
  findDuplicateReceipts,
  mergeDuplicate,
} from "./services/duplicateReceipts";
import CommunityHome from "./components/CommunityHome";
import { likeCountsFromDevice, loadLikedPosts } from "./services/postLikes";
import { tripDeletionReach } from "./services/tripDeletionReach";
import {
  Friendship,
  Person,
  acceptFriend,
  fetchCompanionSeats,
  fetchFriendships,
  fetchPeople,
  findPersonByEmail,
  friendIdsFor,
  removeFriend,
  requestFriend,
} from "./services/friendships";
import { friendRequestNotices } from "./services/friendRequestNotices";
import { tripsWithFriend } from "./services/tripsWithFriend";
import { friendProblem } from "./services/friendProblem";
import { personOrStranger } from "./services/personOrStranger";
import FriendsPanel from "./components/FriendsPanel";
import SavedCollectionsPanel from "./components/SavedCollectionsPanel";
import PublicCollectionView from "./components/PublicCollectionView";
import PublicTripView from "./components/PublicTripView";
import AddStopToTripSheet from "./components/AddStopToTripSheet";
import TripShareSheet from "./components/TripShareSheet";
import {
  loadCollectionMembership,
  loadSavedCollections,
  saveCollectionMembership,
  saveSavedCollections,
} from "./services/savedCollectionPersistence";
import {
  newCollection,
  publishCollection,
  unpublishCollection,
} from "./services/collectionLifecycle";
import { itemsForLink } from "./services/collectionPublish";
import { savedFromCollection } from "./services/collectionSave";
import { mergeTripInspirations } from "./services/inspirationMerge";
import {
  PublicCollection,
  readPublicCollection,
  replaceCollectionItems,
  saveCollection,
} from "./services/savedCollectionSync";
import { collectionFromUrl } from "./services/collectionLifecycle";
import {
  saveTripShareState,
  listPublicTrips,
  readPublicProfileCounts,
  readPublicTrip,
} from "./services/tripPublishSync";
import type { TripShareFields } from "./services/tripPublishing";
import {
  stopAsCollectionItem,
  stopToItineraryItem,
  tripFromUrl,
} from "./services/tripPublishing";
import type { PublishedCollectionCard } from "./components/PublishedCards";
import { listPublicCollections } from "./services/savedCollectionSync";
import FriendProfileScreen from "./components/FriendProfileScreen";
import BookingImportSheet from "./components/BookingImportSheet";
import TripPlanBriefScreen from "./components/TripPlanBriefScreen";
import { BriefTransport, TripPlanBrief, briefToTripSetup } from "./services/tripPlanBrief";
import { generateTripInspirationProposal } from "./services/itineraryPlanningService";
import { buildTripPlanningInput } from "./services/tripInspirationSelection";
import { BookingReadout, DerivedTrip, tripFromBookings } from "./services/tripFromBookings";
import { viewerIdentityNotice } from "./services/viewerIdentityNotice";
import { flightAnchorsFromParsed } from "./services/flightIntake";
import { tripCountry } from "./services/tripCountry";
import { TripScope, effectiveTripScope } from "./services/tripScope";
import { passportExpiryState } from "./services/passportExpiryState";
import { preferredCountryName, sameCountry } from "./services/countryIdentity";
import type { ParsedFlight } from "./services/flightIntake";
import { CompanionSeat, companionSuggestions } from "./services/companionSuggestions";
import {
  deletedTripIds,
  forgetDeletedTrip,
  rememberDeletedTrip,
  withoutDeleted,
} from "./services/deletedTrips";
import {
  reconcileDeletedSavedPlaces,
  rememberDeletedSavedPlaces,
  withoutDeletedSavedPlaces,
} from "./services/deletedSavedPlaces";
import {
  needsPlaceBackfill,
  placeBackfillPatch,
} from "./services/tripPlaceBackfill";
import TravelSosScreen from "./components/TravelSosScreen";
import TravelHome from "./components/TravelHome";
import AppBottomNav, { AppSection } from "./components/AppBottomNav";
import ExploreBottomNav from "./components/ExploreBottomNav";
import Marketplace from "./components/Marketplace";
import { HelpRequest } from "./services/serviceMatching";
import { spendingProfile, spendingProfileBrief } from "./services/spendingProfile";
import { ActivityPlanProposal } from "./services/activityPlanProposal";
import { PlanEventType, buildPlanEvent, recordPlanEvent } from "./services/planLearningEvents";
import {
  deleteServiceRequest,
  fetchMyServiceRequests,
  publishServiceRequest,
} from "./services/serviceRequests";
import ItineraryCalendar from "./components/ItineraryCalendar";
import ItineraryItemForm from "./components/ItineraryItemForm";
import FlightAnchorsForm from "./components/FlightAnchorsForm";
import StayUploadCard from "./components/StayUploadCard";
import RentalUploadCard from "./components/RentalUploadCard";
import OptionalPlanSections from "./components/OptionalPlanSections";
import FinishedTripReport from "./components/FinishedTripReport";
import { tripIsSettled } from "./services/viewerSettlementBalance";
import { countFinishedTrips } from "./services/tripIsFinished";
import { sectionIsExpected } from "./services/tripSections";
import { ParsedRental } from "./services/rentalIntake";
import { briefChips, promptQuestions, travellerBriefText } from "./services/travellerBrief";
import { drivingPreparationFor } from "./services/drivingDocuments";
import { flightArrivals, reconcileFlightDerivedItems } from "./services/flightDerivedItems";
import { stayToItineraryItems, staysFromItinerary } from "./services/stayIntake";
import {
  TransferEstimate,
  checkInTimeFromArrival,
  reconcileTransfers,
  transferPairs,
} from "./services/airportTransfer";
import type { ItinerarySlice } from "./services/itineraryImageSlices";
import {
  alreadySaved,
  mergeScreenshotInspirations,
  slicesToSavedInspirations,
} from "./services/screenshotInspiration";
import { applyTripInspirations } from "./services/applyTripInspirations";
import { effectiveTaxRule } from "./services/effectiveTaxRule";
import { manualInspirationFrom } from "./services/manualInspiration";
import { buildTripAreas } from "./services/tripAreas";
import { inspirationGroupToItineraryItem } from "./services/inspirationToItinerary";
import { mergeSharedTaxRule, toSharedTaxRule } from "./services/sharedTaxRule";
import { matchesTripDestination, selectPlannedInspirationGroupIds, selectTripInspirationGroups } from "./services/tripInspirationSelection";
import { flightModeFromAnchors } from "./services/tripSyncMapping";
import ItineraryPlanningAssistant from "./components/ItineraryPlanningAssistant";
import TravelBookView from "./components/TravelBookView";
import PointsDashboard from "./components/PointsDashboard";
import MapExplorer from "./components/MapExplorer";
import {
  Plus,
  CheckCircle,
  Trash2,
  Users,
  Globe,
  ArrowLeft,
  Pencil,
  CalendarDays,
  Info,
  ShoppingBag,
  Award,
  Sparkles,
  Receipt,
  Share2,
} from "lucide-react";
import { io, Socket } from "socket.io-client";
import QRShareModal from "./components/QRShareModal";
import JoinTripByLinkSheet from "./components/JoinTripByLinkSheet";
import CreateEditTripScreen, {
  TripSetupValues,
} from "./components/CreateEditTripScreen";
import { planTripDeletion } from "./services/tripDeletion";
import {
  buildArchivedTrip,
  readStoredTravelBook,
} from "./services/archiveTrip";
import {
  dedupeFlightAnchors,
  readDraftStore,
  TripDraft,
  writeDraftStore,
} from "./services/tripPersistence";
import TripWorkspaceShell, {
  WorkspaceSection,
} from "./components/TripWorkspaceShell";
import TripPlanOverview from "./components/TripPlanOverview";
import TripLiveOverview from "./components/TripLiveOverview";
import TripRecapScreen from "./components/TripRecapScreen";
import TripWays from "./components/TripWays";
import {
  JournalsByItem,
  PLACE_JOURNAL_TRIP_ID,
  fetchPlaceJournals,
  fetchTripJournals,
  placeJournalKey,
  saveJournal,
} from "./services/journalSync";
import { resolvePlace } from "./services/placeService";
import {
  fetchPreparationSuggestions,
  PreparationSuggestionRequestError,
} from "./services/preparationSuggestionService";
import { researchTravelRules } from "./services/travelRulesService";
import { classifyLegacyTravelRuleAction } from "./services/travelRuleTaskComposer";
import {
  loadCommunityPosts,
  saveCommunityPosts,
} from "./services/communityPostPersistence";
import {
  loadSavedTravelInspirations,
  saveSavedTravelInspirations,
} from "./services/savedTravelInspirationPersistence";
import TripInspirationPlanner from "./components/TripInspirationPlanner";
import { buildAcceptedItineraryItems } from "./services/itineraryAcceptance";
import { enrichProposalPlaces, PlacePreview, previewPlaceResolution } from "./services/itineraryPlaceEnrichment";
import { routeOptimisedProposal } from "./services/routeOptimisedProposal";
import type { AdjustmentApplyResult, ProposalAcceptanceResult } from "./components/TripInspirationPlanner";
import {
  applyItineraryAdjustment,
  ItineraryAdjustmentChange,
  ItineraryAdjustmentProposal,
} from "./services/itineraryAdjustment";
import type { PendingItinerarySuggestion } from "./components/ItineraryCalendar";
import {
  itemsForDay,
  moveItemToDay,
  orderItemsForDay,
  placeNewStopByTime,
  sortDayByTime,
  reorderWithinDay,
} from "./services/itineraryOrdering";
import { applyDurationChange, rescheduleFromItem, resequenceDayTimes } from "./services/itineraryTimeline";
import {
  applyFixedEventAdjustment,
  FixedEventAdjustment,
  isFixedItem,
} from "./services/itineraryFixedEvents";
import { CATEGORY_RULES, placeCategory } from "./services/placeCategory";
import { visitsByPlace } from "./services/visitedPlaces";
import ScreenshotItineraryIntake from "./components/ScreenshotItineraryIntake";
import GlobalActionSheet, {
  GlobalActionContext,
} from "./components/GlobalActionSheet";
import CreateCommunityPostScreen from "./components/CreateCommunityPostScreen";
import CommunityPostDetail from "./components/CommunityPostDetail";
import { fetchPlacePhoto } from "./services/placePhotoService";
import SavedTravelDestinationDetail from "./components/SavedTravelDestinationDetail";
import { applyResolvedPlace, ResolvedPlaceFields } from "./services/applyResolvedPlace";
import AccountScreen from "./components/AccountScreen";
import CreatorCenterScreen from "./components/CreatorCenterScreen";
import AuthScreen from "./components/AuthScreen";
import AuthLandingScreen from "./components/AuthLandingScreen";
import {
  fetchProfile,
  getSession,
  signOut,
  subscribeToAuthChanges,
  updateProfile,
  AuthProfile,
} from "./services/authService";
import { supabaseConfigured } from "./services/supabaseClient";
import {
  migrateLocalOwnership,
  OwnershipMigrationDebug,
} from "./services/ownershipMigration";

// Helper to generate unique IDs safe for all environments
const generateId = () => {
  return Date.now().toString(36) + Math.random().toString(36).substring(2, 10);
};

type OwnershipSaveDebug = {
  currentUserIdAtSave: string;
  savedByUserIdInput: string;
  savedObjectSavedByUserId: string;
  storageSavedByUserId: string;
};
type SavePipelineDebug = {
  authStatus: string;
  currentUserId: string;
  confirmClicked: boolean;
  selectedSliceCount: number;
  selectedSliceIds: string[];
  handlerEntered: boolean;
  saveObjectsCreated: number;
  filteredOutCount: number;
  dedupeMatchCount: number;
  stateCountBefore: number;
  stateCountInsideSetterPrev: number;
  stateCountInsideSetterNext: number;
  persistEffectTriggered: boolean;
  countPassedToPersistence: number;
  storageParsedCountAfter: number;
  error: string;
};

// The on-screen diagnostics were built to chase a specific migration bug
// and have sat at the top of four screens ever since. Kept, because that class
// of bug is invisible without them, but off unless deliberately switched on:
// run `localStorage.setItem('trippie:debug', '1')` in the console.
const debugPanelsEnabled = () =>
  import.meta.env.DEV &&
  typeof window !== "undefined" &&
  window.localStorage.getItem("trippie:debug") === "1";

const OwnershipDebugPanel: React.FC<{
  authStatus: AuthStatus;
  authUserId?: string;
  anonymousUserId: string;
  currentUserId: string;
  saveDebug: OwnershipSaveDebug;
  pipelineDebug: SavePipelineDebug;
  migrationDebug: OwnershipMigrationDebug | null;
}> = ({
  authStatus,
  authUserId,
  anonymousUserId,
  currentUserId,
  saveDebug,
  pipelineDebug,
  migrationDebug,
}) => {
  const value = (item: string | number | undefined | null) =>
    item === undefined || item === null || item === "" ? "none" : String(item);
  if (!debugPanelsEnabled()) return null;
  return (
    <>
      <section className="w-full border-b border-amber-300 bg-amber-50 px-3 py-2 font-mono text-[10px] leading-4 text-amber-950">
        <strong className="text-[11px]">OWNERSHIP MIGRATION DEBUG</strong>
        <div className="mt-1 grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-x-3">
          <span>authStatus</span>
          <span>{authStatus}</span>
          <span>authUserId</span>
          <span className="truncate">{value(authUserId)}</span>
          <span>anonymousUserId</span>
          <span className="truncate">{anonymousUserId}</span>
          <span>currentUserId</span>
          <span className="truncate">{currentUserId}</span>
          <span>currentUserIdAtSave</span>
          <span className="truncate">
            {value(saveDebug.currentUserIdAtSave)}
          </span>
          <span>savedByUserIdInput</span>
          <span className="truncate">
            {value(saveDebug.savedByUserIdInput)}
          </span>
          <span>savedObjectSavedByUserId</span>
          <span className="truncate">
            {value(saveDebug.savedObjectSavedByUserId)}
          </span>
          <span>storageSavedByUserId</span>
          <span className="truncate">
            {value(saveDebug.storageSavedByUserId)}
          </span>
          <span>matchingSavedCount</span>
          <span>{migrationDebug?.savedInspirationsMatched ?? 0}</span>
          <span>migratedSavedCount</span>
          <span>{migrationDebug?.savedInspirationsMigrated ?? 0}</span>
          <span>ownerAfterMigration</span>
          <span className="truncate">
            {value(migrationDebug?.authenticatedUserId)}
          </span>
          <span>communityPostsMatched</span>
          <span>{migrationDebug?.communityPostsMatched ?? 0}</span>
          <span>communityPostsMigrated</span>
          <span>{migrationDebug?.communityPostsMigrated ?? 0}</span>
          <span>tripDraftsOwnedMatched</span>
          <span>{migrationDebug?.tripDraftsOwnedMatched ?? 0}</span>
          <span>tripDraftsMigrated</span>
          <span>{migrationDebug?.tripDraftsMigrated ?? 0}</span>
          <span>tripHistoryOwnedMatched</span>
          <span>{migrationDebug?.tripHistoryOwnedMatched ?? 0}</span>
          <span>tripHistoryMigrated</span>
          <span>{migrationDebug?.tripHistoryMigrated ?? 0}</span>
          <span>legacyUnownedTripDrafts</span>
          <span>{migrationDebug?.legacyUnownedTripDrafts ?? 0}</span>
          <span>legacyUnownedTripHistory</span>
          <span>{migrationDebug?.legacyUnownedTripHistory ?? 0}</span>
          <span>provenanceChanged</span>
          <span>{migrationDebug?.provenanceChanged ?? 0}</span>
          <span>migrationMarkerWritten</span>
          <span>{migrationDebug?.migrationMarkerWritten ? "YES" : "NO"}</span>
          <span>markerFromUserId</span>
          <span className="truncate">
            {value(migrationDebug?.anonymousUserId)}
          </span>
          <span>markerToUserId</span>
          <span className="truncate">
            {value(migrationDebug?.authenticatedUserId)}
          </span>
        </div>
      </section>
      <section className="w-full border-b border-sky-300 bg-sky-50 px-3 py-2 font-mono text-[10px] leading-4 text-sky-950">
        <strong className="text-[11px]">SAVE PIPELINE DEBUG</strong>
        <div className="mt-1 grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-x-3">
          <span>authStatus</span>
          <span>{pipelineDebug.authStatus}</span>
          <span>currentUserId</span>
          <span className="truncate">{pipelineDebug.currentUserId}</span>
          <span>confirmClicked</span>
          <span>{pipelineDebug.confirmClicked ? "YES" : "NO"}</span>
          <span>selectedSliceCount</span>
          <span>{pipelineDebug.selectedSliceCount}</span>
          <span>selectedSliceIds</span>
          <span className="truncate">
            {pipelineDebug.selectedSliceIds.join(", ") || "none"}
          </span>
          <span>handlerEntered</span>
          <span>{pipelineDebug.handlerEntered ? "YES" : "NO"}</span>
          <span>saveObjectsCreated</span>
          <span>{pipelineDebug.saveObjectsCreated}</span>
          <span>filteredOutCount</span>
          <span>{pipelineDebug.filteredOutCount}</span>
          <span>dedupeMatchCount</span>
          <span>{pipelineDebug.dedupeMatchCount}</span>
          <span>stateCountBefore</span>
          <span>{pipelineDebug.stateCountBefore}</span>
          <span>setterPrev</span>
          <span>{pipelineDebug.stateCountInsideSetterPrev}</span>
          <span>setterNext</span>
          <span>{pipelineDebug.stateCountInsideSetterNext}</span>
          <span>persistEffectTriggered</span>
          <span>{pipelineDebug.persistEffectTriggered ? "YES" : "NO"}</span>
          <span>countPassedToPersistence</span>
          <span>{pipelineDebug.countPassedToPersistence}</span>
          <span>storageParsedCountAfter</span>
          <span>{pipelineDebug.storageParsedCountAfter}</span>
          <span>error</span>
          <span>{pipelineDebug.error || "none"}</span>
        </div>
      </section>
    </>
  );
};

/**
 * The rule's text, whichever field the research put it in.
 *
 * I broke this earlier tonight: the research was changed to return `points`
 * and told 「不要用 description 欄位」, while the only thing that renders a rule
 * reads `description`. The cards came back with a title, a link and no words
 * — 「海關申報物品確認」 with nothing under it.
 *
 * Joined here rather than carried as an array, because a new field on
 * ShoppingItem would have to be added in three places — the autosave, the
 * hydrate, and the loader's hand-written rebuild — and the third is the one
 * that was silently dropping planBrief an hour ago. Points are sentences and
 * the display splits on sentences, so the round trip is exact.
 */
const ruleText = (action: EntryActionableItem): string | undefined => {
  const points = (action.points || []).map(point => point.trim()).filter(Boolean);
  if (points.length === 0) return action.description;
  // A point already ending in punctuation keeps it; the rest get a 。 so the
  // display can find the seams again.
  // i18n-data: the seam the display splits on, not a sentence anyone reads
  return points.map(point => (/[。！？.]$/.test(point) ? point : `${point}。`)).join('');
};

const mergeTravelRuleActionsIntoShoppingList = (
  previous: ShoppingItem[],
  actions: EntryActionableItem[],
): ShoppingItem[] => {
  const knownActions = actions.filter(
    (action) => action.actionType !== "other",
  );
  const result = [...previous];
  knownActions.forEach((action) => {
    const typedMatches = result.filter(
      (item) =>
        item.sourceType === "travel_rules" &&
        item.travelRuleActionType === action.actionType,
    );
    const legacyMatch =
      typedMatches.length === 0
        ? result.find(
            (item) =>
              classifyLegacyTravelRuleAction(item.name) === action.actionType &&
              !item.sourceType,
          )
        : undefined;
    const existing = typedMatches[0] || legacyMatch;
    if (existing) {
      const updated = {
        ...existing,
        name: action.title,
        sourceType: "travel_rules" as const,
        travelRuleActionType: action.actionType,
        travelRuleNecessity: action.necessity || existing.travelRuleNecessity,
        description: ruleText(action) || existing.description,
        timingText: action.timingText || existing.timingText,
        source: action.source || existing.source,
      };
      result[result.indexOf(existing)] = updated;
      typedMatches.slice(1).forEach((duplicate) => {
        result.splice(result.indexOf(duplicate), 1);
      });
    } else {
      result.push({
        id: generateId(),
        name: action.title,
        isPurchased: false,
        phase: "pre",
        sourceType: "travel_rules",
        travelRuleActionType: action.actionType,
        travelRuleNecessity: action.necessity,
        description: ruleText(action),
        timingText: action.timingText,
        source: action.source,
      });
    }
  });
  actions
    .filter((action) => action.actionType === "other")
    .forEach((action) => {
      const existing = result.find(
        (item) =>
          item.sourceType === "travel_rules" &&
          item.travelRuleActionType === "other" &&
          item.name.trim().toLowerCase() === action.title.trim().toLowerCase(),
      );
      if (!existing)
        result.push({
          id: generateId(),
          name: action.title,
          isPurchased: false,
          phase: "pre",
          sourceType: "travel_rules",
          travelRuleActionType: "other",
          description: ruleText(action),
          timingText: action.timingText,
          source: action.source,
        });
    });
  return result;
};

const getReliableDraftName = (name: string) => {
  const normalizedName = name.trim();
  if (
    !normalizedName ||
    /^(?:destination\s*tbd|tbd|unknown|n\/?a)$/i.test(normalizedName)
  ) {
    return null;
  }
  return normalizedName;
};

// Helper to calculate date range from expenses (Fallback if no explicit date set)
const getExpenseDateRange = (expensesList: Expense[]) => {
  if (expensesList.length === 0) {
    return { start: "", end: "" };
  }
  const sorted = [...expensesList].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
  );
  return { start: sorted[0].date, end: sorted[sorted.length - 1].date };
};

// Helper to format date range for display (e.g. 2024/01/01 - 01/05)
const formatDateRange = (s: string, e: string) => {
  if (!s || !e) return "";
  const start = s.split("T")[0].replace(/-/g, "/");
  const end = e.split("T")[0].replace(/-/g, "/");
  if (start === end) return start;
  // Check if same year
  if (start.substring(0, 4) === end.substring(0, 4)) {
    return `${start} - ${end.substring(5)}`;
  }
  return `${start} - ${end}`;
};

// Helper to migrate legacy expenses. Every call site knows its trip/draft id,
// so the canonical owner TripMember id is derived rather than guessed; without
// one the legacy "me" default is kept unchanged.
const migrateExpenses = (data: any[], tripId?: string): Expense[] =>
  migrateLegacyExpenses(data, ownerMemberIdForTrip(tripId));

// The roster is now derived in one place (services/tripRoster) so member typing,
// owner-shaped id rejection and viewer resolution cannot drift between the
// eight call sites that need a member list.
const buildTripMembers = (
  tripId: string,
  ownerId: string | undefined,
  ownerName: string,
  companions: Companion[],
  friends: Companion[] = [],
): TripMember[] =>
  buildTripRoster({
    tripId,
    ownerUserId: ownerId,
    ownerName,
    companions,
    friends,
  });

// Bills on a finished trip, re-filed against that trip's own dates. Already
// stamped means it has been done; doing it again would undo manual corrections.
const refileHistoryExpensePhases = (trip: any, expenses: Expense[]): Expense[] =>
  refileExpensePhasesByDate(expenses, {
    startDate: typeof trip?.startDate === 'string' ? trip.startDate : undefined,
    endDate: typeof trip?.endDate === 'string' ? trip.endDate : undefined,
  });

// Helper to migrate legacy shopping list
const migrateShoppingList = (data: any[]): ShoppingItem[] => {
  return data.map((item) => ({
    ...item,
    phase: item.phase || "pre", // Default legacy items to 'pre'
  }));
};

const App: React.FC = () => {
  const { t } = useTranslation();
  // Navigation State
  const [viewMode, setViewMode] = useState<
    | "bookshelf"
    | "tripSetup"
    | "trip"
    | "community"
    | "marketplace"
    | "points"
    | "map"
  >("bookshelf");
  /*
    「我覺得社群現在可以先隱藏」 — so the app opens on the thing it is: a trip
    planner and a ledger. 社群 still exists and 探索靈感 still reaches it.
  */
  const [appSection, setAppSection] = useState<AppSection>("trips");
  const [communityPosts, setCommunityPosts] =
    useState<CommunityPost[]>(loadCommunityPosts);
  const [savedTravelInspirations, setSavedTravelInspirations] = useState<
    SavedTravelInspiration[]
  >(loadSavedTravelInspirations);
  /*
    收藏集 — the named lists, and which saved places each one holds.

    Local, like the places they draw from. A collection nobody has published
    is nobody else's business, and keeping it on the device until then is the
    cheapest honest reading of 「private by default」. Publishing is what talks
    to the server.
  */
  const [savedCollections, setSavedCollections] = useState(loadSavedCollections);
  /*
    Somebody else's collection, when the app was opened on their link.

    Read once from the address, like `?join=`. `visiting` holds what the
    server handed back; `undefined` while it is being fetched and `null` when
    the link opens onto nothing — which is the same answer for private,
    never published, revoked and wrongly-tokened, because 「you may not see
    this」 tells a stranger that something is there.
  */
  const [visitingLink] = useState(() => (typeof window === "undefined"
    ? undefined
    : collectionFromUrl(window.location.search)));
  const [visiting, setVisiting] = useState<PublicCollection | null | undefined>(undefined);
  const [visitClosed, setVisitClosed] = useState(false);
  /*
    Somebody else's trip, when the app was opened on their `?tr=` link.

    The same three states as a collection visit, for the same reasons:
    `undefined` while it is being fetched, `null` when the link opens onto
    nothing — private, unpublished, revoked and wrongly-tokened all land
    there, because 「you may not see this」 tells a stranger something is there.
  */
  const [visitingTripLink] = useState(() => (typeof window === "undefined"
    ? undefined
    : tripFromUrl(window.location.search)));
  const [visitingTrip, setVisitingTrip] = useState<PublishedTrip | null | undefined>(undefined);
  const [tripVisitClosed, setTripVisitClosed] = useState(false);
  /* One stop of theirs, on its way onto a day of the visitor's own. */
  const [addingStop, setAddingStop] = useState<PublishedTripStop | null>(null);
  /*
    What the profile being read has published, and the server's own figures.

    Asked of the server rather than counted here: this device has no way to
    know how many trips a stranger has, and a profile that states a number it
    invented is a profile lying about somebody.
  */
  const [profilePublished, setProfilePublished] = useState<{
    trips: PublishedTripCard[];
    collections: PublishedCollectionCard[];
    counts?: PublicProfileCounts;
  }>({ trips: [], collections: [] });
  /*
    我的紀錄 at a place, as opposed to at a stop on a plan.

    「這家店是分帳 因此我沒有原始帳目的紀錄 我就就不能傳圖跟做備注」 — the bill
    belongs to whoever paid it, so this is what the person who ate there
    gets instead. Private: the row policy is `author_id = auth.uid()`.
  */
  const [placeJournals, setPlaceJournals] = useState<JournalsByItem>({});
  const [collectionMembership, setCollectionMembership] = useState(loadCollectionMembership);
  const [communityView, setCommunityView] = useState<
    "home" | "create" | "detail"
  >("home");
  const [selectedCommunityPostId, setSelectedCommunityPostId] = useState<
    string | null
  >(null);
  const [selectedSavedDestination, setSelectedSavedDestination] = useState<{
    country: string;
    city: string;
  } | null>(null);
  // Destination context carried from a saved-destination page into the existing
  // Create Trip flow. Prefill only — nothing is persisted until the user submits.
  const [pendingTripDestination, setPendingTripDestination] = useState<{
    country: string;
    city: string;
  } | null>(null);

  // The prefill belongs to one visit to the setup screen. Clearing it on exit
  // covers every route out — back, submit, and the AI-planner shortcut alike — so
  // it can never bleed into an unrelated trip created later.
  useEffect(() => {
    if (viewMode !== "tripSetup") setPendingTripDestination(null);
  }, [viewMode]);
  const selectedCommunityPost =
    communityPosts.find((post) => post.id === selectedCommunityPostId) ?? null;
  const [isGlobalActionOpen, setIsGlobalActionOpen] = useState(false);
  /**
   * The screenshot reader, opened from the root 「+」.
   *
   * 「這個加號 點開希望可以有匯入旅行筆記截圖 要準備幫用戶切片」 — the reader was mounted
   * inside the trip planner, so it could only be reached by opening a trip
   * first. The screenshots arrive from a friend before there is a trip.
   */
  const [isScreenshotIntakeOpen, setIsScreenshotIntakeOpen] = useState(false);
  const [isJoinTripOpen, setIsJoinTripOpen] = useState(false);
  const [tripSetupMode, setTripSetupMode] = useState<"create" | "edit">(
    "create",
  );

  const [anonymousUserId] = useState<string>(() => {
    let id = localStorage.getItem("trippie_user_id");
    if (!id) {
      id = generateId();
      localStorage.setItem("trippie_user_id", id);
    }
    return id;
  });
  const [authStatus, setAuthStatus] = useState<AuthStatus>("loading");
  const [authUser, setAuthUser] = useState<{
    id: string;
    email?: string;
    user_metadata?: Record<string, unknown>;
  } | null>(null);
  const [authProfile, setAuthProfile] = useState<AuthProfile | null>(null);
  const [accountView, setAccountView] = useState<
    "account" | "auth" | "landing" | "creator"
  >("account");
  const [authEntryContext, setAuthEntryContext] = useState<
    "account" | "community"
  >("account");
  const [authReturnSection, setAuthReturnSection] =
    useState<AppSection>("community");
  const [ownershipMigrationDebug, setOwnershipMigrationDebug] =
    useState<OwnershipMigrationDebug | null>(null);
  const [ownershipSaveDebug, setOwnershipSaveDebug] =
    useState<OwnershipSaveDebug>({
      currentUserIdAtSave: "",
      savedByUserIdInput: "",
      savedObjectSavedByUserId: "",
      storageSavedByUserId: "",
    });
  const [savePipelineDebug, setSavePipelineDebug] = useState<SavePipelineDebug>(
    {
      authStatus: "loading",
      currentUserId: "",
      confirmClicked: false,
      selectedSliceCount: 0,
      selectedSliceIds: [],
      handlerEntered: false,
      saveObjectsCreated: 0,
      filteredOutCount: 0,
      dedupeMatchCount: 0,
      stateCountBefore: 0,
      stateCountInsideSetterPrev: 0,
      stateCountInsideSetterNext: 0,
      persistEffectTriggered: false,
      countPassedToPersistence: 0,
      storageParsedCountAfter: 0,
      error: "",
    },
  );
  const ownershipMigrationAttemptedRef = useRef<string | null>(null);
  /*
    Which trips have already spent their one place lookup — including the ones
    where it came back with nothing. A backfill that forgets its attempt still
    renders a correct cover and bills a Place lookup on every pass doing it.
  */
  const placeBackfillAttemptedRef = useRef<Set<string>>(new Set());
  /** 旅途安心, opened from inside a trip and returning to it. */
  const [isSosOpen, setIsSosOpen] = useState(false);
  const [returnToCommunityComposer, setReturnToCommunityComposer] =
    useState(false);
  const currentUserId = authUser?.id ?? anonymousUserId;
  const userId = currentUserId;

  const [socket, setSocket] = useState<Socket | null>(null);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  /* 分享設定 for the open trip — publishing, as opposed to inviting. */
  const [isTripShareOpen, setIsTripShareOpen] = useState(false);

  const [currentPhase, setCurrentPhase] = useState<Phase>("pre");
  const [workspaceSection, setWorkspaceSection] =
    useState<WorkspaceSection>("overview");
  /*
    「100%還原」 — the overview's row of ways out needs three doors the
    workspace did not have: the plan opened on its map, the shopping list as a
    sheet, and the shell's own 更多 drawer.
  */
  const [planningOnMap, setPlanningOnMap] = useState(false);
  const [shoppingSheetOpen, setShoppingSheetOpen] = useState(false);
  /** 旅程回顧 — the whole trip read back, opened from the overview. */
  const [recapOpen, setRecapOpen] = useState(false);
  /**
   * 「日記只給自己看」 — this account's own writing, per stop.
   *
   * Read from `itinerary_journals`, where RLS returns nobody else's. Kept
   * out of the trip snapshot on purpose: everything in there is shared by
   * definition, and a private note riding along in it would be one refactor
   * away from being published.
   */
  const [journals, setJournals] = useState<JournalsByItem>({});
  /*
    The map request is spent once the traveller leaves the plan, so the next
    地圖 tap is a new request rather than a `true` that never changed.
  */
  useEffect(() => {
    if (workspaceSection !== "planning") setPlanningOnMap(false);
  }, [workspaceSection]);
  const [walletPhase, setWalletPhase] = useState<WalletPhase>("pre");
  const [postComments, setPostComments] = useState<PostComment[]>(() => loadPostComments());

  /*
    「這裡要有可以加朋友的欄位」.

    Loaded only when signed in, because a friendship is between accounts and
    there is nothing to ask about otherwise. The people behind the ids are
    fetched alongside, so the list shows faces rather than uuids.
  */
  const [friendships, setFriendships] = useState<Friendship[]>([]);
  /*
    Whose page is open, if anybody's.

    「點擊這個好友可以看到他公開的主頁還有我們的共同旅行紀錄」. The person is held
    rather than the id, because the page needs the name and the cover and this
    is the object the row already had in its hand.
  */
  const [profileFriend, setProfileFriend] = useState<Person | null>(null);
  const [friendPeople, setFriendPeople] = useState<Record<string, Person>>({});

  /*
    The friend list every trip screen reads, derived from real friendships.

    「未來建立旅程可以直接從好友名單加入旅伴」 — and the screen for it was already
    built: `CompanionsModal` computes `availableFriends` and offers
    `onAddFriendToTrip`, and the create-trip screen already hands it `friends`.

    It was always empty. `friends` was a `useState` seeded from a localStorage
    key nobody ever wrote — `setFriends` had no callers anywhere — so the array
    could only ever be `[]`, and a working picker was offering a list that
    could not be filled.

    One source now, so the friends panel and the companion picker cannot
    disagree about who your friends are. A friend whose profile has not loaded
    yet is left out rather than listed as 「旅伴」: a row you cannot recognise is
    not a row you can choose from.
  */
  const friends = useMemo<Companion[]>(
    () => friendIdsFor(friendships, authUser?.id)
      .map(id => friendPeople[id])
      .filter((person): person is Person => Boolean(person?.displayName?.trim()))
      .map(person => ({ id: person.id, name: person.displayName.trim() })),
    [friendships, friendPeople, authUser?.id],
  );
  /*
    Seats on shared trips, read from the server.

    「gina已經是跟我有共同建立旅行本的人 是不是可以直接新增成朋友」 — and not from
    `trips` in local state, deliberately: a seat gains its `user_id` on the
    server when the invite is claimed, so the owner's own copy of that seat may
    still carry no account. Reading the local roster would suggest nobody, on
    the device most likely to have companions.
  */
  const [companionSeats, setCompanionSeats] = useState<CompanionSeat[]>([]);

  /*
    匯入旅程資料, which until now went to the blank new-trip form — the same
    place as 新增旅程 beside it — while the readers it promised sat inside
    trips, reachable only by somebody who had already typed in the dates their
    boarding pass was holding.

    What was read hands over to the ordinary setup form rather than saving
    directly. The traveller confirms in the screen they already know, and
    currency, budget and companions keep their single home.
  */
  const [isBookingImportOpen, setIsBookingImportOpen] = useState(false);
  /*
    告訴我你的旅行計畫 — the questionnaire behind 「AI 幫我排行程」.

    That tile went to `tripSetup`, the blank new-trip form, which is where
    新增旅程 beside it already goes. Two tiles, one outcome, and the one
    promising a generated itinerary handed over an empty form.

    「不用合併」: 匯入旅程資料 keeps its own sheet. This is a separate door.
  */
  const [isPlanBriefOpen, setIsPlanBriefOpen] = useState(false);
  /*
    Kept after the trip is created so the second half of this work — making
    the planner honour the start time, the pace and the way of travelling —
    has the traveller's answers to read. Nothing consumes it yet, and it is
    not pretended otherwise on screen.
  */
  // Declared beside the rest of the trip's state, below `initialActiveDraft`,
  // because a cold start has to seed them from the stored draft. See there.
  const [importedTrip, setImportedTrip] = useState<DerivedTrip | null>(null);
  /*
    What the import actually read, kept until the trip exists to put it on.

    「我剛從這邊上傳機票 有成功建立旅冊 但是沒有將航班資訊放入行程表」. The sheet
    has always handed the readout over as its second argument and this screen
    took only the first, so the trip was created from the flights and the
    flights themselves were dropped on the floor.
  */
  const [importedBookings, setImportedBookings] = useState<BookingReadout | null>(null);

  const reloadFriendships = useCallback(async () => {
    if (!authUser?.id) { setFriendships([]); setCompanionSeats([]); return; }
    const seats = await fetchCompanionSeats();
    setCompanionSeats(seats.status === 'ok' ? seats.data : []);
    const result = await fetchFriendships();
    if (result.status !== 'ok') { setFriendships([]); return; }
    setFriendships(result.data);
    const ids = Array.from(new Set(result.data.flatMap(row => [row.requesterId, row.addresseeId])))
      .filter(id => id !== authUser.id);
    const people = await fetchPeople(ids);
    if (people.status === 'ok') {
      setFriendPeople(Object.fromEntries(people.data.map(person => [person.id, person])));
    }
  }, [authUser?.id]);

  useEffect(() => { void reloadFriendships(); }, [reloadFriendships]);

  /*
    Asked again when there is a reason to think the answer changed.

    「但我這邊可能需要看到好友清單」 — a friendship is the one record here that
    somebody else completes. This device fetched it on sign-in and after its
    own taps, so when Gina pressed ✓ on her phone his list went on reading
    「還沒有好友」 until the app was reloaded, with nothing on screen admitting
    it was showing an old answer.

    Two moments, both free: opening 我, which is the screen the list is on,
    and coming back to the tab, which is what a traveller does after telling
    somebody 「accept it」. Not a poll — a request every few seconds to learn
    nothing is a request nobody asked for.
  */
  useEffect(() => {
    if (appSection !== 'profile') return;
    void reloadFriendships();
  }, [appSection, reloadFriendships]);

  useEffect(() => {
    const again = () => { if (document.visibilityState === 'visible') void reloadFriendships(); };
    window.addEventListener('focus', again);
    document.addEventListener('visibilitychange', again);
    return () => {
      window.removeEventListener('focus', again);
      document.removeEventListener('visibilitychange', again);
    };
  }, [reloadFriendships]);
  const [customCategories, setCustomCategories] = useState<CustomCategories>(
    () => loadCustomCategories(),
  );
  /*
    Which of the traveller's own categories hold goods.

    「這個符合退稅資格但沒有顯示」 — 保養美妝品 is a category they invented, so the
    refund rules, which know only the built-in buckets, could not see a
    lipstick inside it. Answered once per category and kept here beside the
    categories themselves.
  */
  const [refundableCustomCategories, setRefundableCustomCategories] =
    useState<CustomCategoryRefundability>(() => loadRefundableCustomCategories());
  const decideCustomCategoryRefundable = useCallback((name: string, refundable: boolean) => {
    setRefundableCustomCategories(current => {
      const next = decideCustomCategory(current, name, refundable);
      saveRefundableCustomCategories(next);
      return next;
    });
  }, []);
  const [expenseFormPhase, setExpenseFormPhase] = useState<Phase | undefined>(
    undefined,
  );
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isCompanionsOpen, setIsCompanionsOpen] = useState(false);
  const [isCountryModalOpen, setIsCountryModalOpen] = useState(false);
  const [isTravelIdentityOpen, setIsTravelIdentityOpen] = useState(false);
  const [isVisaModalOpen, setIsVisaModalOpen] = useState(false);
  const [isTravelBookOpen, setIsTravelBookOpen] = useState(false);

  // Community & Social State
  const [publicTrips, setPublicTrips] = useState<PublicTrip[]>([]);
  const [userProfile, setUserProfile] = useState<UserProfile>(() => {
    const saved = localStorage.getItem("trippie_profile");
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as UserProfile;
        const passports = Array.isArray(parsed.passports)
          ? parsed.passports.filter(
              (passport) =>
                passport &&
                typeof passport.id === "string" &&
                typeof passport.country === "string",
            )
          : [];
        return {
          ...parsed,
          passports,
          defaultPassportId: passports.some(
            (passport) => passport.id === parsed.defaultPassportId,
          )
            ? parsed.defaultPassportId
            : undefined,
        };
      } catch {
        /* use a clean profile below */
      }
    }
    return {
      id: "me",
      name: t('app.label.traveller'),
      points: 1200,
      trippieCoins: 50,
      level: 3,
      passports: [],
    };
  });
  const profilePassports = userProfile.passports || [];
  const [travelBook, setTravelBook] = useState<TravelBook | null>(null);
  // What the traveller pressed 需要真人協助 on, carried from the trip into the
  // service tab so they never retype the thing they already wrote down.
  const [helpRequest, setHelpRequest] = useState<HelpRequest | null>(null);
  /** Help requests this account has published. v1 shows nobody else's. */
  const [serviceRequests, setServiceRequests] = useState<ServiceRequest[]>([]);
  const [marketplaceServices, setMarketplaceServices] = useState<
    MarketplaceService[]
  >([
    {
      id: "s1",
      providerName: "Yuki",
      serviceType: "BOOKING",
      title: t('app.seed.service1Title'),
      description: t('app.seed.service1Blurb'),
      price: 500,
      currency: "TWD",
      rating: 4.9,
    },
    {
      id: "s2",
      providerName: "Marco",
      serviceType: "GUIDE",
      title: t('app.seed.service2Title'),
      description: t('app.seed.service2Blurb'),
      price: 1200,
      currency: "TWD",
      rating: 4.8,
    },
  ]);

  const [inboxMessages, setInboxMessages] = useState<InboxMessage[]>([
    {
      id: "msg1",
      serviceTitle: t('app.seed.inbox1Service'),
      sender: "Alice",
      lastMessage: t('app.seed.inbox1Message'),
      time: "10:30 AM",
      unread: true,
    },
    {
      id: "msg2",
      serviceTitle: t('app.seed.inbox2Service'),
      sender: "Bob",
      lastMessage: t('app.seed.inbox2Message'),
      time: t('app.seed.inbox2Time'),
      unread: false,
    },
  ]);


  // Form Prefill State
  const [initialFormCategory, setInitialFormCategory] = useState<
    Category | undefined
  >(undefined);
  const [initialFormDescription, setInitialFormDescription] = useState<
    string | undefined
  >(undefined);
  const [initialFormAmount, setInitialFormAmount] = useState<
    number | undefined
  >(undefined);
  const [initialFormCurrency, setInitialFormCurrency] = useState<
    string | undefined
  >(undefined);
  const [formLinkedItemId, setFormLinkedItemId] = useState<string | undefined>(
    undefined,
  );
  const [editingExpense, setEditingExpense] = useState<Expense | undefined>(
    undefined,
  );
  // Expense awaiting delete confirmation. Holding the record itself (not just
  // an id) lets the modal render from canonical data without re-querying state.
  // Dev-only: view the ledger as another TripMember. Never set in production.
  const [devViewerOverride, setDevViewerOverride] = useState<string | null>(null);
  // Pending confirmation for consequential actions. Holding the callback keeps
  // each caller's own follow-up next to its own wording.
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  // Expense whose dispute thread is open. Stored by id so the modal always
  // renders the current record rather than a stale copy.
  const [disputeExpenseId, setDisputeExpenseId] = useState<string | null>(null);
  /*
    Questions waiting on somebody.

    「我提出疑問後，希望對方要收到疑問的通知📢」 — a dispute used to be written onto
    the expense and then sit there, visible only as a badge on one row of one
    list, on the phone of whoever happened to scroll to that day.
  */
  const [seenDisputeNotices, setSeenDisputeNotices] = useState<string[]>(() => loadSeenNotices());
  const dismissDisputeNotice = useCallback((noticeId: string) => {
    setSeenDisputeNotices(current => {
      const next = current.includes(noticeId) ? current : [...current, noticeId];
      saveSeenNotices(next);
      return next;
    });
  }, []);
  // The edit form is open as a proposal: the submitted values become a request
  // for the creator to approve, never a direct write.
  const [isProposalMode, setIsProposalMode] = useState(false);
  const [pendingExpenseDeletion, setPendingExpenseDeletion] = useState<{
    expense: Expense;
    adminCreatorName?: string;
  } | null>(null);

  const [toast, setToast] = useState<{
    msg: string;
    type: "success" | "error";
  } | null>(null);

  const [initialDraftStore] = useState(readDraftStore);
  const [drafts, setDrafts] = useState<TripDraft[]>(initialDraftStore.drafts);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(
    initialDraftStore.activeDraftId,
  );
  const [forceDraftEmptyState, setForceDraftEmptyState] = useState(false);
  const initialActiveDraft = initialDraftStore.drafts.find(
    (draft) => draft.id === initialDraftStore.activeDraftId,
  );
  const [itinerary, setItinerary] = useState<ItineraryItem[]>(
    () => initialActiveDraft?.itinerary || [],
  );
  const [itineraryFormItem, setItineraryFormItem] = useState<
    ItineraryItem | null | undefined
  >(undefined);
  const [itineraryFormDate, setItineraryFormDate] = useState<
    string | undefined
  >(undefined);
  const [flightAnchors, setFlightAnchors] = useState<FlightAnchor[]>(
    () => dedupeFlightAnchors(initialActiveDraft?.flightAnchors) || [],
  );
  const [flightMode, setFlightMode] = useState<TripFlightMode>(
    () => initialActiveDraft?.flightMode || "ROUND_TRIP",
  );
  const [savedInspirations, setSavedInspirations] = useState<
    SavedInspiration[]
  >(() => initialActiveDraft?.savedInspirations || []);
  const [selectedPassportId, setSelectedPassportId] = useState<
    string | undefined
  >(() => initialActiveDraft?.selectedPassportId);
  const isHydratingTripRef = useRef(false);
  /** The ledger's own way into the batch receipt reader. */
  const batchReceiptInputRef = useRef<HTMLInputElement>(null);
  const [isBatchScanning, setIsBatchScanning] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ done: 0, total: 0 });
  /**
   * Receipts that may be two photographs of one purchase, and the import
   * waiting on an answer about them.
   */
  const [duplicatePrompt, setDuplicatePrompt] = useState<{
    pairs: DuplicatePair[];
    resolve: (mergeIndexes: number[]) => void;
  } | null>(null);
  /*
    Defined here, used in several returns. The import can be started from the
    ledger or from the bookshelf, and those are different screens with
    different early returns — a prompt mounted in only one of them would never
    appear for half the people who triggered it.
  */
  const [duplicatePromptContext, setDuplicatePromptContext] = useState<
    "import" | "ledger"
  >("import");
  const duplicatePromptOverlay = duplicatePrompt ? (
    <DuplicateReceiptPrompt
      pairs={duplicatePrompt.pairs}
      onResolve={duplicatePrompt.resolve}
      context={duplicatePromptContext}
    />
  ) : null;
  const activeDraftIdRef = useRef<string | null>(
    initialDraftStore.activeDraftId,
  );
  // Read inside the socket listener, which is registered once and would
  // otherwise close over the signed-out value for the rest of the session —
  // the same reason the draft id above is held in a ref.
  const authUserIdRef = useRef<string | undefined>(undefined);

  // Country & Tax Rules
  /*
    Which country this trip's shopping list compares prices against.

    Per-trip, like `planBrief`: a Taiwan-based traveller flying to Korea may
    be buying for somebody in Canada. Empty means 「use my residence」, which
    is the common case and is read from the Profile.
  */
  const [comparisonCountryCode, setComparisonCountryCode] = useState<string>(
    () => initialActiveDraft?.comparisonCountryCode || "",
  );
  const [travelCountry, setTravelCountry] = useState<string>(() => {
    return initialActiveDraft?.travelCountry || "";
  });
  /*
    國內 or 國外, as this trip was set up.

    Stored rather than derived on every render, and deliberately: a traveller
    who moves house would otherwise have every trip they have ever taken
    silently reclassified, and the preparation page would start hiding entry
    rules on a trip that needed them. Absent means nobody resolved it, which
    `effectiveTripScope` turns back into a derivation at the point of use.
  */
  /*
    How the traveller said they will get around on this trip.

    Per-trip, so it is restored and reset everywhere `tripScope` is — including
    `handleOpenCompletedTrip`, which forgot the scope and is the whole reason
    「我選了國內旅遊 還是問我入境規定」 happened tonight.
  */
  const [tripTransport, setTripTransport] = useState<BriefTransport[] | undefined>(
    () => initialActiveDraft?.tripTransport,
  );
  const [tripScope, setTripScope] = useState<TripScope | undefined>(
    () => initialActiveDraft?.tripScope,
  );

  const [tripDestination, setTripDestination] = useState<string>(() => {
    return initialActiveDraft?.destination || "";
  });
  const tripDestinationDraft = drafts.find(
    (draft) => draft.id === activeDraftId,
  );
  const tripDestinationCoordinates =
    tripDestinationDraft &&
    typeof tripDestinationDraft.destinationLatitude === "number" &&
    typeof tripDestinationDraft.destinationLongitude === "number"
      ? {
          latitude: tripDestinationDraft.destinationLatitude,
          longitude: tripDestinationDraft.destinationLongitude,
        }
      : undefined;

  // Saved inspirations picked for THIS trip's planning. Deliberately separate
  // from the SavedTravelInspiration store: selecting never writes back to it.
  const [selectedInspirationGroupIds, setSelectedInspirationGroupIds] = useState<
    string[]
  >([]);

  const [originCountry, setOriginCountry] = useState<string>(() => {
    // i18n-data: the stored origin, compared against countryIdentity's keys
    return localStorage.getItem("trippie_origin_country") || "台灣";
  });

  const [taxRule, setTaxRule] = useState<TaxRule | null>(() => {
    return initialActiveDraft?.taxRule || null;
  });

  // Visa Info State (Persisted)
  const [visaInfo, setVisaInfo] = useState<VisaInfo | null>(() => {
    return initialActiveDraft?.visaInfo || null;
  });
  const [travelRules, setTravelRules] = useState<TravelRules | undefined>(
    () => initialActiveDraft?.travelRules,
  );
  const [isRefundSettlementOpen, setIsRefundSettlementOpen] = useState(false);
  const [refundSettlementEstimate, setRefundSettlementEstimate] = useState<
    number | undefined
  >();

  const [isFetchingTaxRule, setIsFetchingTaxRule] = useState(false);

  // Companions State
  const [companions, setCompanions] = useState<Companion[]>(() => {
    return initialActiveDraft?.companions || [];
  });

  // Shopping List State
  const [shoppingList, setShoppingList] = useState<ShoppingItem[]>(() => {
    return initialActiveDraft?.shoppingList
      ? migrateShoppingList(initialActiveDraft.shoppingList)
      : [];
  });

  // Current Expenses (The Active Draft)
  const [expenses, setExpenses] = useState<Expense[]>(() => {
    if (!initialActiveDraft?.expenses) return [];
    /*
      The trip that is already open when the app starts never goes through
      handleOpenDraft, so this is its own way in and needs the same date rule.
      Without it the ledger opens on whatever stage was guessed at import.
    */
    return refileExpensePhasesByDate(
      migrateExpenses(initialActiveDraft.expenses, initialActiveDraft.id),
      {
        startDate: initialActiveDraft.startDate,
        endDate: initialActiveDraft.endDate,
      },
    );
  });
  const [settlementBatches, setSettlementBatches] = useState<SettlementBatch[]>(
    () => initialActiveDraft?.settlementBatches || [],
  );

  /*
    The brief and the car hires, read back off the stored draft.

    「只要我關掉重開 這個都是空白的」. Both of these used to be declared two hundred
    lines above `initialActiveDraft`, so they could not be seeded from it —
    they started null on every cold start, and the autosave effect then wrote
    that null back over the stored draft. Saving worked; the next launch
    erased it.

    This is the fourth place a per-trip field has to appear, and the one that
    had no test: the autosave effect, `hydrateDraft`, the loader's rebuild in
    `tripPersistence`, and this. `hydrateDraft` is never called on a cold
    start — the app opens straight into the active draft by seeding each piece
    of state here, one hand-written line at a time.
  */
  const [planBrief, setPlanBrief] = useState<TripPlanBrief | null>(
    () => initialActiveDraft?.planBrief || null,
  );
  const [carRentals, setCarRentals] = useState<ParsedRental[]>(
    () => initialActiveDraft?.carRentals || [],
  );
  const [isSettlementOpen, setIsSettlementOpen] = useState(false);
  const [settlementNavDebug, setSettlementNavDebug] = useState({
    clickCount: 0,
    handlerEntered: false,
    stateBefore: "closed",
    lastNavigationError: "none",
  });

  // Trip Dates (Explicitly set by AI or User, separate from expense dates)
  const [tripStartDate, setTripStartDate] = useState<string>(() => {
    return initialActiveDraft?.startDate || "";
  });
  const [tripEndDate, setTripEndDate] = useState<string>(() => {
    return initialActiveDraft?.endDate || "";
  });
  const [tripCurrency, setTripCurrency] = useState<string>(
    () => initialActiveDraft?.currency || "TWD",
  );
  const [tripBudget, setTripBudget] = useState<number | undefined>(
    () => initialActiveDraft?.budget,
  );

  /*
    The place this trip is about, for the trips that never got one.

    「首圖不見了」 — the cover draws a gradient with no placeId, which is right,
    and until now there was no way out of it: only trip creation ever ran the
    lookup, so a trip made before the field existed, or one whose lookup failed
    at the time, stayed blank forever.

    One lookup, once per trip, attempt recorded whether or not it answered. The
    placeId may be kept indefinitely, so a trip that gets one never asks again.
    See `tripPlaceBackfill`.
  */
  useEffect(() => {
    const draft = tripDestinationDraft;
    if (!draft || !needsPlaceBackfill(draft)) return;
    if (placeBackfillAttemptedRef.current.has(draft.id)) return;
    placeBackfillAttemptedRef.current.add(draft.id);
    let active = true;
    resolvePlace(draft.destination || "", draft.destinationCountry || travelCountry)
      .catch(() => null)
      .then((resolved) => {
        if (!active) return;
        const patch = placeBackfillPatch(draft, resolved);
        if (!patch) return;
        setDrafts((current) =>
          current.map((entry) => (entry.id === draft.id ? { ...entry, ...patch } : entry)));
      });
    return () => { active = false; };
  }, [tripDestinationDraft?.id, tripDestinationDraft?.destination, tripDestinationDraft?.destinationPlaceId]);

  // Destination context handed to the saved-inspiration planner. Memoized so the
  // filtering/grouping pass only reruns when the destination actually changes.
  const tripInspirationContext = useMemo(
    () => ({
      destination: tripDestination,
      destinationCountry: tripDestinationDraft?.destinationCountry,
      destinationLatitude: tripDestinationCoordinates?.latitude,
      destinationLongitude: tripDestinationCoordinates?.longitude,
      destinationPlaceId: tripDestinationDraft?.destinationPlaceId,
      travelCountry,
      startDate: tripStartDate,
      endDate: tripEndDate,
    }),
    [
      tripDestination,
      tripDestinationDraft?.destinationCountry,
      tripDestinationCoordinates?.latitude,
      tripDestinationCoordinates?.longitude,
      tripDestinationDraft?.destinationPlaceId,
      travelCountry,
      tripStartDate,
      tripEndDate,
    ],
  );

  /**
   * The saved places that belong to the trip being synced.
   *
   * The store is one list across every trip this traveller has ever planned,
   * and only this trip's places may be written to this trip's shared table —
   * pushing the whole store would put last year's Tokyo list on Gina's phone.
   * The same destination match the planner uses decides which are which.
   */
  const tripScopedInspirations = useMemo(
    () => savedTravelInspirations.filter((item) =>
      matchesTripDestination(item, tripInspirationContext).matched),
    [savedTravelInspirations, tripInspirationContext],
  );


  // Track which historical trip is currently loaded
  const [currentLoadedTripId, setCurrentLoadedTripId] = useState<string | null>(
    () => {
      return null;
    },
  );

  // A different trip means a different shortlist; never carry the old one over.
  useEffect(() => {
    setSelectedInspirationGroupIds([]);
  }, [activeDraftId, currentLoadedTripId, tripDestination]);

  // Draft Name State (For new trips before archiving)
  const [draftName, setDraftName] = useState<string>(() => {
    return initialActiveDraft?.name || "";
  });

  // Socket Connection & Sync
  useEffect(() => {
    const newSocket = io(window.location.origin);
    setSocket(newSocket);

    newSocket.on("trip-update", (payload: any) => {
      const tripId = payload?.tripId;
      const newState = payload?.state;
      if (!tripId || !newState) return;

      if (tripId !== activeDraftIdRef.current) {
        setDrafts((current) =>
          current.map((draft) =>
            draft.id === tripId
              ? {
                  ...draft,
                  expenses: newState.expenses || draft.expenses,
                  itinerary: optionalBroadcastList<ItineraryItem>(newState.itinerary) ?? draft.itinerary,
                  companions: newState.companions || draft.companions,
                  shoppingList: newState.shoppingList || draft.shoppingList,
                  startDate: newState.startDate ?? draft.startDate,
                  endDate: newState.endDate ?? draft.endDate,
                  name: newState.name ?? draft.name,
                  destination:
                    typeof newState.destination === "string"
                      ? newState.destination || undefined
                      : draft.destination,
                  updatedAt: new Date().toISOString(),
                }
              : draft,
          ),
        );
        return;
      }

      // Whatever the shared tables own, the broadcast may not write. A
      // broadcast cannot know about the expense the other phone added a
      // second ago, and the push that follows deletes whatever its list is
      // missing — so applying one here loses money from both devices and the
      // server at once, silently.
      //
      // The checklist and the trip's own details have no table, so the
      // broadcast is still the only sharing they have and still applies.
      const shared = applicableBroadcastFields(
        newState as Record<string, unknown>,
        cloudOwnsSharedState({
          signedIn: Boolean(authUserIdRef.current),
          syncAvailable: isSyncAvailable(),
        }),
      ) as typeof newState;

      // A ledger handed over by the other traveller is one more way it arrives,
      // so it is filed by date too. See handleOpenDraft.
      if (shared.expenses)
        setExpenses(
          refileExpensePhasesByDate(shared.expenses, {
            startDate: shared.startDate,
            endDate: shared.endDate,
          }),
        );
      const sharedItinerary = optionalBroadcastList<ItineraryItem>(shared.itinerary);
      if (sharedItinerary) setItinerary(sharedItinerary);
      if (shared.companions) setCompanions(shared.companions);
      if (shared.shoppingList) setShoppingList(shared.shoppingList);
      if (shared.startDate) setTripStartDate(shared.startDate);
      if (shared.endDate) setTripEndDate(shared.endDate);
      if (shared.name) setDraftName(shared.name);
      if (typeof shared.destination === "string")
        setTripDestination(shared.destination);
    });

    return () => {
      newSocket.close();
    };
  }, []);

  useEffect(() => {
    activeDraftIdRef.current = activeDraftId;
  }, [activeDraftId]);

  useEffect(() => {
    authUserIdRef.current = authUser?.id;
  }, [authUser?.id]);

  /*
    Categories this device never saw, learned from the ledger it shares.

    「這兩個分類是我分別在電腦與手機創建的 但我目前用手機是看不到用電腦創建的分類」.
    Custom categories live in localStorage and nothing syncs them, so one
    invented on the laptop is missing on the phone — and gets invented again,
    slightly differently. 美妝保養品 and 保養美妝品 are the same idea under two
    names that can never be added together.

    The bills sync, and each one names its category, so the names are already
    here; only the picker was ignoring them.
  */
  useEffect(() => {
    if (expenses.length === 0) return;
    setCustomCategories((current) => {
      const next = adoptCategoriesFromLedger(current, expenses);
      if (next === current) return current;
      saveCustomCategories(next);
      return next;
    });
  }, [expenses]);

  /*
    Bills converted at a rate that was never theirs, put right once per trip.

    「10/3的 有辦法讓匯率 就用10/3的嗎」「連舊的一起算」. Everything recorded before
    the rate carried a date was converted at whatever the rate happened to be
    when the entry was written, so one 18,000 KRW purchase read 408 TWD in the
    list and 432 in its own form. Each currency-and-day is looked up once, and
    a day the feed cannot answer for is left alone rather than rewritten with
    today's number.
  */
  const ratesRepairedForRef = useRef<string | null>(null);
  useEffect(() => {
    const tripId = activeDraftId || currentLoadedTripId;
    if (!tripId || expenses.length === 0) return;
    if (ratesRepairedForRef.current === tripId) return;
    ratesRepairedForRef.current = tripId;

    let cancelled = false;
    (async () => {
      const { repairExpenseRates } = await import('./services/expenseRateRepair');
      const { fetchCurrentExchangeRate } = await import('./services/geminiService');
      const { expenses: next, repaired } = await repairExpenseRates(expenses, {
        rateFor: (currency, date) => fetchCurrentExchangeRate(currency, 'TWD', date),
      });
      if (cancelled || repaired === 0) return;
      setExpenses(next);
      setToast({ msg: t('app.toast.ratesRepaired', { count: repaired }), type: 'success' });
    })();

    return () => { cancelled = true; };
  }, [activeDraftId, currentLoadedTripId, expenses]);

  /*
    The same duplicate question, asked of a ledger that predates it.

    「如果你有疑問的 你把帳圈起來然後要詢問用戶是否合併」. The check runs at import,
    so bills recorded before it exists were never asked about — 釜山 holds two
    OLIVE YOUNG at 18,000 KRW on 10/03 and two more pairs like it, each counted
    twice in the trip's total and in what the other traveller owes.

    Asked, never applied quietly: the pairs are shown side by side and merged
    only where the traveller ticks them. Two genuinely separate purchases of the
    same price on the same day are a real thing, and only the person who was
    there knows which this is.
  */
  const ledgerScannedForRef = useRef<string | null>(null);
  /*
    Answers kept on this device, because the cloud cannot carry them.

    「這每次都跳出詢問 我已經回答過了」 — written onto the records, the answer was
    wiped by the next snapshot: a shared trip hydrates on every open and the
    expense mapping has no column for it. Here it survives, because the cloud
    never sees it.
  */
  const dismissedDuplicatesRef = useRef(loadDismissedDuplicates());
  useEffect(() => {
    const tripId = activeDraftId || currentLoadedTripId;
    if (!tripId || expenses.length < 2 || duplicatePrompt) return;
    if (ledgerScannedForRef.current === tripId) return;
    ledgerScannedForRef.current = tripId;

    /*
      Nobody is asked to merge records on a guessed identity.

      「這還是我的帳 Gina 依然收到」 — filtering to the viewer's own expenses was
      not enough, because `resolveViewer` answers `owner-fallback` when it
      cannot match the signed-in user to a seat: her device believed she was
      him, so his receipts passed a filter that asks 「are these yours」.

      `isResolved` already guards the payer default and two screens for the
      same reason. A merge rewrites two records; doing that on an identity the
      app admits it is guessing at is the one case where asking nothing is the
      only safe answer.

      Only on a shared trip, though. A solo traveller who never signed in is
      unresolved too, and for them the fallback is simply correct — every
      expense really is theirs. Refusing there would have switched the whole
      feature off for the common case to protect the rare one, which an
      existing test said out loud the moment I tried it.
    */
    const sharedWithOthers = settlementMembers.some(member => member.type !== 'owner');
    if (sharedWithOthers && !viewerResolution.isResolved) return;

    /*
      Only the viewer's own bills.

      「目前這個畫面是出現在Gina的帳本 然後這些是我的帳」. The scan read every
      expense on a shared trip, so the second traveller was shown his receipts
      and asked whether to merge them — and merging is an edit, which
      `canEditExpense` gives to the creator alone. The screen was asking her
      to do something the permission layer would have refused.

      Filtered on the way in rather than on the way out, so a pair can never
      contain somebody else's record even by accident: a merge rewrites both
      halves, so both have to be hers.
    */
    const mine = expenses.filter(expense => isExpenseCreator({
      expense,
      viewerMemberId,
      viewerIsKnown,
      tripOwnerMemberId: activeOwnerMemberId,
    }));

    const pairs = stillWorthAsking(
      findDuplicateReceipts({ incoming: mine }),
      dismissedDuplicatesRef.current,
      tripId,
    );
    if (pairs.length === 0) return;

    setDuplicatePromptContext("ledger");
    setDuplicatePrompt({
      pairs,
      resolve: (mergeIndexes) => {
        setDuplicatePrompt(null);
        setDuplicatePromptContext("import");
        /*
          A pair left unticked has been answered: these are two purchases.

          「這以前已經被詢問過一次」 — without recording it the sweep asked again on
          every open, and a question re-asked is a question the traveller stops
          reading. Remembered on both records so it is settled whichever one is
          looked at next.
        */
        const declined = pairs.filter((_, index) => !mergeIndexes.includes(index));
        // Remembered here first: this is the copy that survives the next sync.
        dismissedDuplicatesRef.current = rememberDismissed(
          dismissedDuplicatesRef.current,
          tripId,
          declined,
        );
        if (declined.length > 0) {
          const distinct = new Map<string, Set<string>>();
          const note = (a: string, b: string) => {
            if (!distinct.has(a)) distinct.set(a, new Set());
            distinct.get(a)!.add(b);
          };
          declined.forEach((pair) => {
            note(pair.keep.id, pair.drop.id);
            note(pair.drop.id, pair.keep.id);
          });
          const remember = (list: Expense[]) =>
            list.map((expense) => {
              const others = distinct.get(expense.id);
              if (!others) return expense;
              return {
                ...expense,
                notDuplicateOf: Array.from(
                  new Set([...(expense.notDuplicateOf || []), ...others]),
                ),
              };
            });
          setExpenses((prev) => remember(prev));
          setTripHistory((prev) =>
            prev.map((trip) => ({ ...trip, expenses: remember(trip.expenses) })),
          );
        }
        applyDuplicateMerges(pairs, mergeIndexes);
      },
    });
  }, [activeDraftId, currentLoadedTripId, expenses, duplicatePrompt]);

  // Sync state to server when it changes and we are in a shared trip
  useEffect(() => {
    const syncTripId = activeDraftId || currentLoadedTripId;
    if (socket && syncTripId) {
      socket.emit("update-trip", {
        tripId: syncTripId,
        state: createSharedTripBroadcastState({
          expenses,
          itinerary,
          companions,
          shoppingList,
          startDate: tripStartDate,
          endDate: tripEndDate,
          name: draftName,
          destination: tripDestination,
        }),
      });
    }
  }, [
    expenses,
    itinerary,
    companions,
    shoppingList,
    tripStartDate,
    tripEndDate,
    draftName,
    tripDestination,
    socket,
    activeDraftId,
    currentLoadedTripId,
  ]);

  useEffect(() => {
    const syncTripId = activeDraftId || currentLoadedTripId;
    if (socket && syncTripId) {
      socket.emit("join-trip", syncTripId);
    }
  }, [socket, activeDraftId, currentLoadedTripId]);

  /**
   * A scanned invite goes down the same road a tapped link does.
   *
   * What stood here fabricated a local trip from the scanned payload: same id,
   * empty contents, no membership on the server. It synced nothing and showed
   * a success toast, which is worse than an error because it looks like it
   * worked. Authorisation lives in `claim_trip_invite`; navigating to the link
   * reaches the one implementation that performs it.
   */
  const handleScanInviteToken = (token: string) => {
    setIsShareModalOpen(false);
    window.location.href = inviteLinkFor(token, window.location.origin);
  };

  const handleOpenShareModal = () => {
    if (!activeDraftId && !currentLoadedTripId) {
      const newId = generateId();
      const now = new Date().toISOString();
      const sharedDraft: TripDraft = {
        id: newId,
        ownerId: userId,
        name: draftName || t('app.label.newSharedTrip'),
        destination: tripDestination || undefined,
        startDate: tripStartDate,
        endDate: tripEndDate,
        expenses,
        companions,
        shoppingList,
        travelCountry: travelCountry || undefined,
        tripScope,
        taxRule: taxRule || undefined,
        visaInfo: visaInfo || undefined,
        travelRules,
        createdAt: now,
        updatedAt: now,
      };
      // Joining it again is asking for it back, in as many words.
      forgetDeletedTrip(sharedDraft.id);
      setDrafts((prev) => [...prev, sharedDraft]);
      hydrateDraft(sharedDraft);
    }
    setIsShareModalOpen(true);
  };

  // Archived Trips
  const [tripHistory, setTripHistory] = useState<Trip[]>(() => {
    const saved = localStorage.getItem("trippie_history");
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    return parsed.map((trip: any) => ({
      ...trip,
      /*
        「這些歸帳」「要按照日期」 — a finished trip's bills were filed by category
        at import, so 釜山 10/02–10/07 shows 10/03 purchases under 回國機場消費.
        Re-filed against this trip's own dates once, then stamped, so a stage the
        traveller corrects by hand later survives the next load.
      */
      expenses: refileHistoryExpensePhases(
        trip,
        migrateExpenses(
          Array.isArray(trip.expenses) ? trip.expenses : [],
          trip.id,
        ),
      ),
      companions: Array.isArray(trip.companions) ? trip.companions : [],
      shoppingList: Array.isArray(trip.shoppingList)
        ? migrateShoppingList(trip.shoppingList)
        : [],
      itinerary: Array.isArray(trip.itinerary) ? trip.itinerary : undefined,
      travelCountry:
        typeof trip.travelCountry === "string" ? trip.travelCountry : undefined,
      tripScope:
        trip.tripScope === "domestic" || trip.tripScope === "international"
          ? trip.tripScope
          : undefined,
      tripTransport: Array.isArray(trip.tripTransport) ? trip.tripTransport : undefined,
      comparisonCountryCode:
        typeof trip.comparisonCountryCode === "string" ? trip.comparisonCountryCode : undefined,
      travelBook: readStoredTravelBook(trip),
      taxRule: trip.taxRule || undefined, // Ensure legacy data works
      visaInfo: trip.visaInfo || undefined, // New field support
    }));
  });

  // Determine initial view mode
  useEffect(() => {
    // Persist logic handled by localStorage hooks below
  }, []);

  useEffect(() => {
    let active = true;
    getSession()
      .then(async (session) => {
        if (!active) return;
        if (session?.user) {
          setAuthUser(session.user);
          setAuthStatus("authenticated");
          try {
            const profile = await fetchProfile(session.user.id);
            setAuthProfile(
              profile || {
                userId: session.user.id,
                displayName:
                  typeof session.user.user_metadata?.display_name === "string"
                    ? session.user.user_metadata.display_name
                    : t('app.label.trippieTraveller'),
              },
            );
          } catch {
            setAuthProfile({
              userId: session.user.id,
              displayName:
                typeof session.user.user_metadata?.display_name === "string"
                  ? session.user.user_metadata.display_name
                  : t('app.label.trippieTraveller'),
            });
          }
        } else setAuthStatus("anonymous");
      })
      .catch(() => {
        if (active) setAuthStatus("anonymous");
      });
    const subscription = subscribeToAuthChanges(async (_event, session) => {
      if (!active) return;
      if (session?.user) {
        setAuthUser(session.user);
        setAuthStatus("authenticated");
        try {
          const profile = await fetchProfile(session.user.id);
          setAuthProfile(
            profile || {
              userId: session.user.id,
              displayName:
                typeof session.user.user_metadata?.display_name === "string"
                  ? session.user.user_metadata.display_name
                  : t('app.label.trippieTraveller'),
            },
          );
        } catch {
          setAuthProfile({
            userId: session.user.id,
            displayName:
              typeof session.user.user_metadata?.display_name === "string"
                ? session.user.user_metadata.display_name
                : t('app.label.trippieTraveller'),
          });
        }
      } else {
        setAuthUser(null);
        setAuthProfile(null);
        setAuthStatus("anonymous");
      }
    });
    return () => {
      active = false;
      if ("data" in subscription) subscription.data.subscription.unsubscribe();
      else subscription.unsubscribe();
    };
  }, []);

  // Persistance
  /*
    Guarded for the same reason as the draft store above: a full device must
    not be able to unmount the app from inside an effect.
  */
  useEffect(() => {
    try {
      localStorage.setItem("trippie_profile", JSON.stringify(userProfile));
    } catch (error) { console.error('Profile write failed:', error); }
  }, [userProfile]);
  useEffect(() => {
    try {
      localStorage.setItem("trippie_history", JSON.stringify(tripHistory));
    } catch (error) { console.error('History write failed:', error); }
  }, [tripHistory]);
  useEffect(() => {
    saveCommunityPosts(communityPosts);
  }, [communityPosts]);
  useEffect(() => {
    saveSavedTravelInspirations(savedTravelInspirations);
    /*
      A place that is on the shelf is, by definition, not deleted. Driven off
      the list rather than written into each of the four save paths — screenshot,
      manual entry, a published trip, somebody's collection — because a rule
      with four homes is a rule with four answers.
    */
    reconcileDeletedSavedPlaces(savedTravelInspirations);
    setSavePipelineDebug((current) => ({
      ...current,
      persistEffectTriggered: true,
      countPassedToPersistence: savedTravelInspirations.length,
      storageParsedCountAfter: JSON.parse(
        localStorage.getItem("trippie_saved_travel_inspirations_v1") || "[]",
      ).length,
    }));
    if (ownershipSaveDebug.currentUserIdAtSave) {
      const persisted = JSON.parse(
        localStorage.getItem("trippie_saved_travel_inspirations_v1") || "[]",
      ) as SavedTravelInspiration[];
      const persistedOwner =
        persisted.find(
          (item) =>
            item.savedByUserId === ownershipSaveDebug.savedByUserIdInput,
        )?.savedByUserId || "";
      setOwnershipSaveDebug((current) => ({
        ...current,
        storageSavedByUserId: persistedOwner,
      }));
    }
  }, [savedTravelInspirations]);

  /* The named lists, and their contents, beside the places they draw from. */
  useEffect(() => { saveSavedCollections(savedCollections); }, [savedCollections]);
  useEffect(() => { saveCollectionMembership(collectionMembership); }, [collectionMembership]);

  /* The link somebody was sent, fetched once. */
  useEffect(() => {
    if (!visitingLink) return;
    let stopped = false;
    void readPublicCollection(visitingLink.id, visitingLink.token).then(result => {
      if (stopped) return;
      setVisiting(result.status === "ok" ? result.data : null);
    });
    return () => { stopped = true; };
  }, [visitingLink]);

  /* The trip link somebody was sent, fetched once. */
  useEffect(() => {
    if (!visitingTripLink) return;
    let stopped = false;
    void readPublicTrip(visitingTripLink.id, visitingTripLink.token).then(result => {
      if (stopped) return;
      setVisitingTrip(result.status === "ok" ? result.data : null);
    });
    return () => { stopped = true; };
  }, [visitingTripLink]);

  /*
    What the person whose profile is open has published.

    Cleared first, so the previous person's trips never sit under the next
    person's name for the length of a request — a profile briefly showing
    somebody else's holidays is worse than one that shows none.
  */
  useEffect(() => {
    if (!profileFriend) { setProfilePublished({ trips: [], collections: [] }); return; }
    const who = profileFriend.id;
    let stopped = false;
    setProfilePublished({ trips: [], collections: [] });
    void Promise.all([
      listPublicTrips(who),
      listPublicCollections(who),
      readPublicProfileCounts(who),
    ]).then(([trips, collections, counts]) => {
      if (stopped) return;
      setProfilePublished({
        trips: trips.status === "ok" ? trips.data : [],
        collections: collections.status === "ok" ? collections.data : [],
        ...(counts.status === "ok" ? { counts: counts.data } : {}),
      });
    });
    return () => { stopped = true; };
  }, [profileFriend]);

  /*
    Saving somebody else's places into this traveller's own collection.

    Whole records rather than references: a reference would make the
    creator's later edit rewrite somebody else's notebook. The merge that
    follows folds a place they already hold rather than listing it twice,
    and it is the same merge the rest of the saved list uses.
  */
  const handleSaveFromCollection = (items: SavedCollectionItem[]) => {
    if (!visiting) return;
    const saved = savedFromCollection(items, {
      savedByUserId: currentUserId,
      collectionId: visiting.id,
      publisherId: visiting.ownerId,
      makeId: generateId,
    });
    setSavedTravelInspirations(current => mergeTripInspirations([...current, ...saved]));
  };

  /*
    Saving places off somebody else's published trip.

    Routed through the same `savedFromCollection` the collection link uses,
    via `stopAsCollectionItem`. Two save paths would be two answers about
    attribution, and the one that drifts is always the newer one.
  */
  const handleSaveFromPublishedTrip = (stops: PublishedTripStop[]) => {
    if (!visitingTrip) return;
    const items = stops.map((stop, index) => stopAsCollectionItem(stop, visitingTrip, index));
    const saved = savedFromCollection(items, {
      savedByUserId: currentUserId,
      collectionId: visitingTrip.id,
      publisherId: visitingTrip.ownerId,
      makeId: generateId,
    });
    setSavedTravelInspirations(current => mergeTripInspirations([...current, ...saved]));
  };

  /*
    One of their stops, onto a day of this traveller's own.

    The item is built by the one converter that builds items and then written
    through `handleAddItineraryItems`, which is how every other route adds to
    a day — including the undated case, where the planner already knows where
    to put a place picked off a list.
  */
  const handleAddStopToTrip = (
    stop: PublishedTripStop,
    choice: { tripId: string; date?: string; remark?: string },
  ) => {
    if (!visitingTrip) return;
    const item = stopToItineraryItem(
      stop, visitingTrip, generateId, choice.date, choice.remark,
    );
    /*
      Written to the stored trip, and to the live itinerary only when that
      trip is the one on screen.

      Both, because they are two copies of the same day: `setItinerary` alone
      is lost for any other trip, and `setDrafts` alone leaves the open screen
      showing a day that is missing what was just added until it reloads.
    */
    setDrafts((current) => current.map((draft) => (draft.id === choice.tripId
      ? {
          ...draft,
          itinerary: [...(draft.itinerary ?? []), item],
          updatedAt: new Date().toISOString(),
        }
      : draft)));
    if (activeDraftId === choice.tripId) setItinerary((current) => [...current, item]);
    setAddingStop(null);
    showToast(t('app.toast.stopAdded', { name: stop.title }));
  };

  /*
    Publishing the open trip, and taking it back.

    The share state is written by its own narrow update rather than riding on
    the ordinary trip save: those columns arrived in `0036`, and a whole-row
    upsert carrying a column the database has not got yet does not fail at
    「publishing is unavailable」, it fails at 「this trip no longer syncs」.

    The local copy is updated whatever the server says, and the failure is
    said out loud. A sheet that closes on an error leaves somebody believing
    they published something that is not there.
  */
  const applyTripShareState = (
    next: TripShareFields, succeeded: string, failed: string,
  ) => {
    setDrafts((current) => current.map((draft) => (draft.id === next.id
      ? { ...draft, ...next } as TripDraft
      : draft)));
    void saveTripShareState(next).then((result) => {
      showToast(result.status === "ok" ? succeeded : `${failed}：${
        result.status === "error" ? result.message : t('app.error.serverUnreachable')
      }`);
    });
  };

  /*
    The trip 分享設定 is about: the stored draft, not the live form fields.

    The draft is what `saveTripShareState` writes against and what the publish
    columns live on. Building one here out of the screen's own state would
    make the sheet publish a trip that exists nowhere else.
  */
  const activeTripForSharing = drafts.find((draft) => draft.id === activeDraftId);

  const handlePublishTrip = (next: TripShareFields) =>
    applyTripShareState(next, t('app.toast.tripPublished'), t('app.error.publishFailed'));

  const handleUnpublishTrip = (next: TripShareFields) =>
    applyTripShareState(next, t('app.toast.tripUnpublished'), t('app.error.unpublishFailed'));

  /*
    Creating, publishing, and taking back a 收藏集.

    The lifecycle decisions are all in `collectionLifecycle`; these three are
    only the wiring. Publishing is the one that leaves the device, and it
    sends a snapshot built by `publishableItems` — the same function the
    preview renders, so what was previewed is what goes.
  */
  const handleCreateCollection = (title: string) => {
    /*
      Named after where the traveller is planning, when the app knows. A
      collection with no place attached is still a collection; this only
      spares somebody typing 「東京」 twice.
    */
    const draftCountry = tripDestinationDraft?.destinationCountry || "";
    const draftCity = tripDestinationDraft?.destination || "";
    setSavedCollections(current => [
      newCollection({ title, country: draftCountry, city: draftCity }, currentUserId, generateId),
      ...current,
    ]);
  };

  /**
   * Which saved places a collection holds.
   *
   * Replaced whole rather than added to one at a time: the order is part of
   * what gets published, and a list that can only be appended to is a list
   * nobody can arrange. An empty collection keeps no entry at all, so the
   * store says 「nothing in it」 by having nothing rather than by holding an
   * empty array.
   */
  const handleChangeCollectionMembership = (collectionId: string, placeIds: string[]) => {
    setCollectionMembership((current) => {
      const next = { ...current };
      if (placeIds.length === 0) delete next[collectionId];
      else next[collectionId] = Array.from(new Set(placeIds));
      return next;
    });

    /*
      A published collection is a link somebody already holds, so the snapshot
      behind it follows the list rather than staying at whatever was in it the
      moment 分享 was pressed. Two copies, one older, is the shape that has
      cost this project a day at a time — and the owner would have no way to
      see the difference, because their own screen reads the local list.
    */
    const published = savedCollections.find(entry => entry.id === collectionId);
    if (published) void pushCollectionItems(published, placeIds);
  };

  /**
   * The snapshot a link reads, rewritten from a list of saved places.
   *
   * The one place that decides what leaves this device for a collection —
   * `publishableItems` still decides what a stranger may see, and a
   * collection nobody can open is never uploaded at all.
   */
  const pushCollectionItems = async (collection: SavedCollection, placeIds: string[]) => {
    const held = placeIds
      .map(id => savedTravelInspirations.find(place => place.id === id))
      .filter((place): place is SavedTravelInspiration => Boolean(place));
    const items = itemsForLink(collection, held, generateId);
    /* Private or revoked: nothing it holds has any business on the server. */
    if (!items) return;
    await replaceCollectionItems(collection.id, items);
  };

  const handlePublishCollection = (collection: SavedCollection) => {
    const published = publishCollection(
      collection,
      collection.visibility === "private" ? "public" : collection.visibility,
    );
    setSavedCollections(current =>
      current.map(entry => (entry.id === published.id ? published : entry)));

    void saveCollection(published).then(result => {
      if (result.status !== "ok") return undefined;
      return pushCollectionItems(published, collectionMembership[published.id] ?? []);
    });
  };

  const handleUnpublishCollection = (collection: SavedCollection) => {
    const revoked = unpublishCollection(collection);
    setSavedCollections(current =>
      current.map(entry => (entry.id === revoked.id ? revoked : entry)));
    /*
      The places stay on the server and the row is simply no longer readable:
      `read_public_collection` refuses a revoked collection from the next
      request onward. Deleting them would take away what the owner still owns.
    */
    void saveCollection(revoked);
  };
  useEffect(() => {
    setSavePipelineDebug((current) => ({
      ...current,
      authStatus,
      currentUserId,
    }));
  }, [authStatus, currentUserId]);
  // Trips this account can see but this device has never held. Trip ids are
  // minted locally, so a second browser signed into the same account starts
  // with a completely different set and would otherwise never find the shared
  // ledger at all. Listed as empty shells; opening one pulls its expenses.
  const [cloudTripNote, setCloudTripNote] = useState<string>("");
  /** Places the traveller has said they went to. See `statedVisits`. */
  const [statedVisits, setStatedVisits] = useState<StatedVisits>(() => loadStatedVisits());
  useEffect(() => { saveStatedVisits(statedVisits); }, [statedVisits]);
  /*
    Star ratings, until `expenses.rating` exists. See `statedRatings` — a
    rating kept only on the expense is wiped by the next cloud read, because
    the server's row wins and has no rating in it.
  */
  const [statedRatings, setStatedRatings] = useState<StatedRatings>(() => loadStatedRatings());
  useEffect(() => { saveStatedRatings(statedRatings); }, [statedRatings]);
  /** Blocks said to be empty on purpose. See `emptiedSlots`. */
  const [emptiedSlotIds, setEmptiedSlotIds] = useState<EmptiedSlots>(() => loadEmptiedSlots());
  useEffect(() => { saveEmptiedSlots(emptiedSlotIds); }, [emptiedSlotIds]);
  /** Trips whose name here disagrees with the cloud's. See `identityDrift`. */
  const [identityDrifts, setIdentityDrifts] = useState<IdentityDrift[]>([]);
  /** Cloud trips this device deleted and therefore will not re-add by itself. */
  const [recoverableTripList, setRecoverableTripList] = useState<RecoverableTrip[]>([]);
  /**
   * The trip ids the account holds. `undefined` until the fetch has answered,
   * which is what keeps 「not uploaded」 off every card on a cold start.
   */
  const [cloudTripIds, setCloudTripIds] = useState<ReadonlySet<string> | undefined>(undefined);
  /** The owner's name as the server stores it, for devices that are not theirs. */
  const [remoteOwnerName, setRemoteOwnerName] = useState<string>("");
  // Latest drafts for the merge below. Comparing inside a setDrafts updater
  // would mean deriving the banner text from inside a function React may run
  // twice or discard — the merge looked broken when only the report was.
  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;

  useEffect(() => {
    if (!authUser?.id || !isSyncAvailable()) {
      setCloudTripNote("");
      // Unknown again, not 「empty」: every card would otherwise read 未上傳.
      setCloudTripIds(undefined);
      return;
    }
    let cancelled = false;
    void fetchMyTrips().then((result) => {
      if (cancelled) return;
      if (result.status !== "ok") {
        setCloudTripNote(
          result.status === "error"
            ? t('app.status.cloudTripsLoadFailed', { message: result.message })
            : t('app.status.cloudTripsDisabled'),
        );
        return;
      }

      const known = new Set(draftsRef.current.map((draft) => draft.id));
      /*
        A trip deleted on this device is not a trip this device is missing.

        「我已全部都刪掉過了 但又一直出現」. This merge asks the server for every
        trip on the account and adds whatever is absent locally — which is the
        exact description of a trip that was just deleted. Every sign-in put
        them back, and deleting again only started the loop over.
      */
      setCloudTripIds(new Set(result.data.map((trip) => trip.id)));
      const forgotten = deletedTripIds();
      /*
        「釜山的旅冊怎麼都不見了」 — the refusal below is correct and was
        silent, which made a trip deleted on this device look exactly like a
        trip gone for good. Reported, not undone.
      */
      setRecoverableTripList(recoverableTrips(
        result.data,
        draftsRef.current.map((draft) => draft.id),
        forgotten,
        declinedRecoveryIds(),
      ));
      const missing = withoutDeleted(result.data, forgotten)
        .filter((trip) => !known.has(trip.id))
        .map((trip) => ({
          id: trip.id,
          name: trip.name,
          destination: trip.destination,
          startDate: trip.startDate,
          endDate: trip.endDate,
          currency: trip.currency,
          // The account that actually owns it, never the one merging it in.
          ownerId: trip.ownerId || undefined,
          expenses: [],
          companions: [],
          shoppingList: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }));

      // "The cloud has two trips" and "this device gained one" are different
      // facts, and only the second one means the merge worked.
      setCloudTripNote(
        t('app.status.cloudTripsCount', { cloud: result.data.length, local: missing.length, total: draftsRef.current.length + missing.length }),
      );
      if (missing.length) setDrafts((current) => [...current, ...missing]);

      /*
        Correct the owner on trips this device already had.

        The merge only ever added what was absent, so a trip pulled down before
        the server was asked for `owner_id` kept the owner it had been given
        locally — the account that pulled it. Reading the column fixed trips
        arriving from now on and left the ones already on the phone saying the
        second traveller owned his 釜山, which is what her settlement screen was
        still reporting: 「應向 Gina 收取 NT$ 16,000」, the right sum owed by the
        wrong person to the wrong person.
      */
      /*
        「我的釜山不見了」 — and it was not, it was wearing 東京's name.

        The `trips` row keeps the name the trip was created under, because
        `ensureTripRow` inserts and never updates. That makes it the only
        surviving copy of an identity this device overwrote, and it also makes
        it stale for every rename the traveller meant. So this reports, and he
        decides. See `identityDrift`.
      */
      setIdentityDrifts(identityDrift(draftsRef.current, result.data));

      const cloudOwnerById = new Map(
        result.data.filter((trip) => trip.ownerId).map((trip) => [trip.id, trip.ownerId as string]),
      );
      const misowned = draftsRef.current.filter((draft) => {
        const owner = cloudOwnerById.get(draft.id);
        return Boolean(owner) && draft.ownerId !== owner;
      });
      if (misowned.length) {
        setDrafts((current) =>
          current.map((draft) => {
            const owner = cloudOwnerById.get(draft.id);
            return owner && draft.ownerId !== owner ? { ...draft, ownerId: owner } : draft;
          }),
        );
      }

      /**
       * Open the trip that was just joined.
       *
       * Accepting an invite ended in a reload and nothing else: the membership
       * was written and the trip appeared in the bookshelf, but the traveller
       * was returned to whatever she had open before. Two trips named 釜山, one
       * hers and empty, one shared with 23 items in it — and nothing on screen
       * said which had happened. This is the first moment the joined trip is
       * known to exist locally, so it is the moment to open it.
       */
      const joinedId = readJoinedTripId(window.localStorage);
      if (!joinedId) {
        /**
         * Nobody just joined, but someone may still be stranded.
         *
         * Her device reopened an empty, device-only 釜山 on every reload while
         * the shared one holding 23 plans sat beside it under the same name.
         * Telling her to pick the right one asks her to know what the shelf
         * never said; when there is exactly one cloud trip and the open one is
         * empty, there is nothing to pick.
         */
        const everyDraft = [...draftsRef.current, ...missing] as TripDraft[];
        const open = everyDraft.find((draft) => draft.id === activeDraftIdRef.current);
        const escape = strandedLocalTripEscape(open, result.data);
        if (!escape) return;
        const target = everyDraft.find((draft) => draft.id === escape.id);
        if (!target) return;
        hydrateDraft(target);
        setViewMode("trip");
        showToast(t('app.toast.sharedTripOpened', { name: target.name || t('app.label.sharedTrip') }));
        return;
      }
      const joined = [...draftsRef.current, ...missing].find(
        (draft) => draft.id === joinedId,
      );
      /*
        「我用這個連結分享給 sherry 但她登入沒看到東京的旅冊」.

        This was a bare `return`. The claim had succeeded, the reload had
        happened, and the trip was not in what the cloud handed back — so the
        app simply carried on, and did it again on every reload, saying
        nothing. The marker is kept, because a later read may still find it;
        what was missing was any admission that it had not.

        The cause is on the server side of the fence: `trips_select` needs a
        `trip_members` row carrying her auth id, and if the claim wrote none —
        or somebody else holds that seat — she can read nothing. That cannot
        be fixed from here, but it can stop being invisible.
      */
      if (!joined) {
        // A toast, not the sync note: the note only reaches the `?sync=1`
        // panel, which is exactly nobody in the situation this describes.
        showToast(
          t('app.toast.joinedButTripNotVisible'),
          "error",
        );
        return;
      }
      clearJoinedTripId(window.localStorage);
      hydrateDraft(joined as TripDraft);
      setViewMode("trip");
      showToast(t('app.toast.joinedTrip', { name: joined.name || t('app.label.sharedTrip') }));
    });
    return () => {
      cancelled = true;
    };
  }, [authUser?.id]);

  // Community posts this account can see: published posts by anyone, plus its
  // own drafts. Remote wins for any post that exists in both, and posts that
  // only exist here (written before signing in) are left alone.
  useEffect(() => {
    if (!authUser?.id || !isSyncAvailable()) return;
    let cancelled = false;
    void fetchCommunityPosts().then((result) => {
      if (cancelled || result.status !== "ok") return;
      setCommunityPosts((current) => {
        const remoteIds = new Set(result.data.map((post) => post.id));
        const localOnly = current.filter((post) => !remoteIds.has(post.id));
        // Anything of this account's own that never made it up goes now, so a
        // post written offline is not stranded on one device forever.
        localOnly
          .filter((post) => isPushablePost(post, authUser.id))
          .forEach((post) => void pushCommunityPost(post));
        return [...result.data, ...localOnly];
      });
    });
    return () => {
      cancelled = true;
    };
  }, [authUser?.id]);

  // Comments for the post being read. Fetched per post rather than all at
  // once: a busy feed's comments are far larger than its posts, and nobody
  // needs the conversation under something they have not opened.
  useEffect(() => {
    if (!selectedCommunityPostId || !authUser?.id || !isSyncAvailable()) return;
    let cancelled = false;
    void fetchComments(selectedCommunityPostId).then((result) => {
      if (cancelled || result.status !== "ok") return;
      setPostComments((current) => {
        const others = current.filter((comment) => comment.postId !== selectedCommunityPostId);
        const next = [...others, ...result.data];
        savePostComments(next);
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [selectedCommunityPostId, authUser?.id]);

  useEffect(() => {
    /*
      「加入圖片 結果不能儲存 會變成全白」. This used to throw inside the commit
      when the device was full — receipt photos live in the draft as base64 —
      and a throw here unmounts the tree. Said instead, because the traveller
      can act on 「空間滿了」 and cannot act on a white screen.
    */
    const result = writeDraftStore(drafts, activeDraftId);
    /*
      Said when the device had to be cleared to fit. The photos are still in
      the cloud and come back on the next read, but the traveller should know
      their phone is full rather than find out by something else failing.
    */
    if (result.saved === true && result.lightened) {
      setToast({
        msg: t('app.toast.localReceiptsEvicted', { count: result.lightened }),
        type: 'success',
      });
    }
    if (result.saved === false) {
      setToast({
        msg: result.reason === 'quota'
          ? t('app.error.storageFullDropPhotos')
          : t('app.error.saveToDeviceFailed'),
        type: 'error',
      });
    }
  }, [drafts, activeDraftId]);
  useEffect(() => {
    if (
      authStatus !== "authenticated" ||
      !authUser?.id ||
      !anonymousUserId ||
      anonymousUserId === authUser.id
    ) {
      if (authStatus === "anonymous")
        ownershipMigrationAttemptedRef.current = null;
      return;
    }
    const migrationKey = `${anonymousUserId}:${authUser.id}`;
    if (ownershipMigrationAttemptedRef.current === migrationKey) return;
    ownershipMigrationAttemptedRef.current = migrationKey;
    try {
      const result = migrateLocalOwnership({
        anonymousUserId,
        authenticatedUserId: authUser.id,
        drafts,
        tripHistory,
        communityPosts,
        savedTravelInspirations,
        activeDraftId,
      });
      setDrafts(result.drafts);
      setTripHistory(result.tripHistory);
      setCommunityPosts(result.communityPosts);
      setSavedTravelInspirations(result.savedTravelInspirations);
      setOwnershipMigrationDebug(result.debug);
    } catch {
      ownershipMigrationAttemptedRef.current = null;
    }
  }, [authStatus, authUser?.id, anonymousUserId]);

  /**
   * Opens the sign-in screen for the invite sheet.
   *
   * That sheet is mounted beside App, so it cannot set this navigation state
   * itself — which is how it ended up telling the friend to sign in with no
   * button under the sentence. It asks; this answers.
   */
  useEffect(() => {
    const open = () => {
      setAuthEntryContext("account");
      setAppSection("profile");
      setAccountView("auth");
    };
    window.addEventListener(OPEN_SIGN_IN_EVENT, open);
    return () => window.removeEventListener(OPEN_SIGN_IN_EVENT, open);
  }, []);

  const handleAuthSuccess = () => {
    setAccountView("account");
    if (returnToCommunityComposer) {
      setReturnToCommunityComposer(false);
      setCommunityView("create");
      setAppSection("community");
      setViewMode("community");
    } else {
      setAppSection("profile");
    }
  };
  const handleAuthSignOut = async () => {
    try {
      await signOut();
      setAuthUser(null);
      setAuthProfile(null);
      setAuthStatus("anonymous");
      ownershipMigrationAttemptedRef.current = null;
    } catch {
      /* auth outage leaves local mode available */
    }
    setAccountView("landing");
    setAuthEntryContext("account");
    setAppSection("profile");
  };
  const handleProfileSave = async (values: {
    displayName: string;
    avatarUrl?: string;
    bio?: string;
  }) => {
    if (!authUser) return;
    const profile = await updateProfile(authUser.id, values);
    setAuthProfile(profile);
  };

  useEffect(() => {
    if (!activeDraftId) return;
    if (isHydratingTripRef.current) {
      isHydratingTripRef.current = false;
      return;
    }

    setDrafts((current) =>
      current.map((draft) =>
        draft.id === activeDraftId
          ? {
              ...draft,
              name: draftName,
              destination: tripDestination || undefined,
              startDate: tripStartDate,
              endDate: tripEndDate,
              expenses: [...expenses],
              companions: [...companions],
              shoppingList: [...shoppingList],
              itinerary: itinerary.length > 0 ? [...itinerary] : undefined,
              flightAnchors:
                flightAnchors.length > 0 ? [...flightAnchors] : undefined,
              flightMode,
              savedInspirations:
                savedInspirations.length > 0
                  ? [...savedInspirations]
                  : undefined,
              settlementBatches,
              planBrief: planBrief || undefined,
              carRentals: carRentals.length > 0 ? [...carRentals] : undefined,
              selectedPassportId,
              travelCountry: travelCountry || undefined,
              tripScope,
              comparisonCountryCode: comparisonCountryCode || undefined,
              taxRule: taxRule || undefined,
              visaInfo: visaInfo || undefined,
              travelRules,
              currency: tripCurrency || undefined,
              budget: tripBudget,
              updatedAt: new Date().toISOString(),
            }
          : draft,
      ),
    );
  }, [
    activeDraftId,
    companions,
    draftName,
    expenses,
    itinerary,
    shoppingList,
    taxRule,
    travelCountry,
    tripScope,
    comparisonCountryCode,
    tripDestination,
    tripEndDate,
    tripStartDate,
    visaInfo,
    travelRules,
    planBrief,
    carRentals,
    flightAnchors,
    flightMode,
    savedInspirations,
    selectedPassportId,
    tripCurrency,
    tripBudget,
    settlementBatches,
  ]);

  // Load public trips (Mock for now, but ready for real API)
  useEffect(() => {
    const mockPublic: PublicTrip[] = tripHistory
      .filter((trip) => trip.expenses.length > 5)
      .map((trip) => ({
        ...trip,
        authorName: t('app.label.anonymousTraveller'),
        likes: Math.floor(Math.random() * 100),
        clones: Math.floor(Math.random() * 50),
        isPublic: true,
        tags: [t('app.seed.tagIndependent'), t('app.seed.tagFood')],
        photos: [],
      }));
    setPublicTrips(mockPublic);
  }, [tripHistory]);

  // AI Itinerary Auto-generation
  useEffect(() => {
    if (viewMode === "trip" && expenses.length > 3 && itinerary.length === 0) {
      extractItineraryFromExpenses(expenses).then((items) => {
        setItinerary((current) => (current.length === 0 ? items : current));
      });
    }
  }, [expenses, viewMode, itinerary.length]);
  // Every anchor id this device has held, including ones just deleted.
  //
  // Anchors do not sync but the items they derive do, so a companion receives
  // flight items without the anchor behind them. Without this set the
  // reconciliation below cannot tell "deleted here" from "never mine", and the
  // companion's device deletes the owner's flights for both of them.
  const knownFlightAnchorIds = useRef<Set<string>>(new Set());
  useEffect(() => {
    for (const anchor of flightAnchors) knownFlightAnchorIds.current.add(anchor.id);
    setItinerary((current) =>
      reconcileFlightDerivedItems(current, flightAnchors, knownFlightAnchorIds.current),
    );
  }, [flightAnchors]);
  useEffect(() => {
    localStorage.setItem("trippie_origin_country", originCountry);
  }, [originCountry]);

  // Toast Timer
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  const showToast = (msg: string, type: "success" | "error" = "success") => {
    setToast({ msg, type });
  };

  const hydrateDraft = (draft: TripDraft) => {
    isHydratingTripRef.current = true;
    setForceDraftEmptyState(false);
    setCurrentLoadedTripId(null);
    setActiveDraftId(draft.id);
    setDraftName(draft.name);
    // A trip named 韓國釜山之旅 already says where it is going. Reading it on
    // open, not only while the name is being typed, is what makes an existing
    // trip fill itself in — otherwise every trip created before this existed
    // stays blank until someone retypes its name.
    // The destination field holds a country. An existing 釜山 is read back to
    // 韓國 rather than left as a city, because everything downstream — entry
    // rules, tax refunds, visas — asks a country-level question.
    const namedPlace =
      detectDestinationFromTripName(draft.destination || "") ||
      detectDestinationFromTripName(draft.name || "");
    setTripDestination(
      namedPlace ? destinationLabel(namedPlace) : draft.destination || "",
    );
    setTripStartDate(draft.startDate);
    setTripEndDate(draft.endDate);
    setTripCurrency(draft.currency || "TWD");
    setTripBudget(draft.budget);
    /*
      「剛剛有一度修好 但是又壞掉」 — the stage was right on load and wrong again
      a moment later. Opening a trip re-applies the stored ledger, and this call
      handed it over exactly as filed: by category, from before the date rule.
      Every way a ledger arrives has to go through the same rule, or the one
      that does not will keep putting 10/03 back under 回國機場消費.
    */
    setExpenses(
      refileExpensePhasesByDate(migrateExpenses(draft.expenses, draft.id), {
        startDate: draft.startDate,
        endDate: draft.endDate,
      }),
    );
    setCompanions(draft.companions || []);
    setShoppingList(migrateShoppingList(draft.shoppingList || []));
    setItinerary(draft.itinerary || []);
    setFlightAnchors(dedupeFlightAnchors(draft.flightAnchors) || []);
    setFlightMode(draft.flightMode || "ROUND_TRIP");
    setSavedInspirations(draft.savedInspirations || []);
    setSelectedPassportId(draft.selectedPassportId);
    setTravelBook(null);
    setIsTravelBookOpen(false);
    setTravelCountry(
      draft.travelCountry || draft.taxRule?.country || namedPlace?.country || "",
    );
    /*
      Per-trip, so it is reset here with everything else.

      `tripStateCannotLeak` caught this one before a traveller did: a scope
      left over from the previous trip would have hidden the entry rules on a
      trip to Japan because the trip before it was a weekend in 台南.
    */
    setTripScope(draft.tripScope);
    setTripTransport(draft.tripTransport);
    setComparisonCountryCode(draft.comparisonCountryCode || "");
    setTaxRule(draft.taxRule || null);
    setVisaInfo(draft.visaInfo || null);
    setTravelRules(draft.travelRules);
    setSettlementBatches(draft.settlementBatches || []);
    setPlanBrief(draft.planBrief || null);
    setCarRentals(draft.carRentals || []);

    // The trip's own dates decide which part of it we are in. Only when a trip
    // has no dates do we fall back to guessing from what has been recorded.
    const byDate = phaseForDate(
      localToday(),
      draft.startDate,
      draft.endDate,
      returnLandingDate(draft.flightAnchors),
    );
    if (byDate) {
      setCurrentPhase(byDate);
    } else {
      const hasPost = draft.expenses.some((expense) => expense.phase === "post");
      const hasDuring = draft.expenses.some(
        (expense) => expense.phase === "during",
      );
      setCurrentPhase(hasPost ? "post" : hasDuring ? "during" : "pre");
    }
  };

  // Helper to determine active trip name
  const currentTripName = activeDraftId
    ? draftName
    : currentLoadedTripId
      ? tripHistory.find((t) => t.id === currentLoadedTripId)?.name || ""
      : draftName;

  // --- Handlers ---
  /**
   * Fill the destination from the trip's name when it is still blank.
   *
   * Naming a trip 「韓國釜山之旅」 and then finding the entry-rules screen
   * saying 「尚未設定目的地」 is the app failing to read something the user
   * already told it. Only ever fills an empty field: a destination someone
   * chose outranks anything inferred from a title.
   */
  const applyDestinationFromName = (newName: string) => {
    if (tripDestination.trim() && travelCountry.trim()) return;
    const detected = detectDestinationFromTripName(newName);
    if (!detected) return;
    if (!tripDestination.trim()) setTripDestination(destinationLabel(detected));
    if (!travelCountry.trim()) setTravelCountry(detected.country);
  };

  const handleNameChange = (newName: string) => {
    applyDestinationFromName(newName);
    if (activeDraftId) {
      setDraftName(newName);
    } else if (currentLoadedTripId) {
      // Update historical trip name immediately
      setTripHistory((prev) =>
        prev.map((t) =>
          t.id === currentLoadedTripId ? { ...t, name: newName } : t,
        ),
      );
    } else {
      // Update draft name
      setDraftName(newName);
    }
  };

  // Logic for renaming from bookshelf
  const handleRenameFromBookshelf = (id: string | null, newName: string) => {
    if (id && drafts.some((draft) => draft.id === id)) {
      setDrafts((prev) =>
        prev.map((draft) =>
          draft.id === id
            ? {
                ...draft,
                name: newName,
                updatedAt: new Date().toISOString(),
              }
            : draft,
        ),
      );
      if (activeDraftId === id) {
        applyDestinationFromName(newName);
        setDraftName(newName);
      }
    } else if (id === null && activeDraftId) {
      applyDestinationFromName(newName);
      setDraftName(newName);
    } else {
      // It's a historical trip
      setTripHistory((prev) =>
        prev.map((t) => (t.id === id ? { ...t, name: newName } : t)),
      );
    }
    showToast(t('app.toast.tripNameUpdated'));
  };

  const handleSaveCountry = async (country: string) => {
    if (country === travelCountry && taxRule) {
      setIsCountryModalOpen(false);
      // If we have country but no Visa Info, trigger check
      if (!visaInfo) setIsVisaModalOpen(true);
      return;
    }
    setTravelCountry(country);
    setVisaInfo(null); // Reset visa info on country change
    setIsFetchingTaxRule(true);
    setTaxRule(null); // Clear old rule

    try {
      const rule = await fetchTaxRefundRules(country);
      if (rule) {
        setTaxRule(rule);
        showToast(
          t('app.toast.taxRuleUpdated', { country: rule.country, amount: rule.minSpend, currency: rule.currency }),
        );
        setIsCountryModalOpen(false);
        // Trigger Visa Check
        setTimeout(() => setIsVisaModalOpen(true), 500);
      } else {
        showToast(t('app.error.taxRuleNotFound'), "error");
      }
    } catch (e) {
      showToast(t('app.error.connectionRetry'), "error");
    } finally {
      setIsFetchingTaxRule(false);
    }
  };

  const handleSaveTravelIdentity = (
    passports: PassportProfile[],
    defaultId?: string,
    selectedId?: string,
  ) => {
    const safeDefaultId = passports.some(
      (passport) => passport.id === defaultId,
    )
      ? defaultId
      : undefined;
    const safeSelectedId = passports.some(
      (passport) => passport.id === selectedId,
    )
      ? selectedId
      : safeDefaultId;
    setUserProfile((profile) => ({
      ...profile,
      passports,
      defaultPassportId: safeDefaultId,
    }));
    setSelectedPassportId(safeSelectedId);
    showToast(t('app.toast.travelIdentitySaved'));
  };


  /**
   * The passport the entry-rules lookup should use.
   *
   * This trip's choice, else the profile default, else the only sensible
   * candidate on file. Requiring an explicit per-trip選擇 meant the overview
   * said 尚未選擇護照 to someone who had exactly one passport saved and had
   * already marked it 預設.
   */
  const resolvedPassport = (
    profilePassports.find(
      (passport) => passport.id === selectedPassportId && passport.countryCode,
    ) ||
    profilePassports.find(
      (passport) =>
        passport.id === userProfile.defaultPassportId && passport.countryCode,
    ) ||
    profilePassports.find((passport) => passport.countryCode)
  );
  const resolvedPassportId = resolvedPassport?.id;
  /**
   * 國內 or 國外 for the trip on screen, or undefined when nobody resolved it.
   *
   * Stored scope wins; otherwise the residence and the trip's country decide.
   * `undefined` deliberately keeps the entry-rules block visible — an
   * unresolved trip is not a domestic one.
   */
  const resolvedTripScope = (() => {
    const resolved = effectiveTripScope(
      tripScope,
      userProfile.residenceCountryCode,
      tripCountry(travelCountry, flightAnchors),
    );
    return resolved === 'unknown' ? undefined : resolved;
  })();

  const resolvedPassportLabel = resolvedPassport
    ? t('app.label.passportOf', { country: resolvedPassport.country })
    : undefined;

  /*
    What the passport card may say about its expiry date — decided once, here.

    The row renders on the trip setup screen and at both entries into the
    preparation page. Comparing the date in each of them would be the defect
    this repo keeps producing: three implementations, and the day one of them
    disagrees is the day somebody reads the wrong answer two days before a
    flight. `today` is passed in rather than read inside the module, so the
    arithmetic is testable on the dates that matter.
  */
  const resolvedPassportExpiry = resolvedPassport?.expiresOn;
  const resolvedPassportExpiryState = passportExpiryState({
    expiresOn: resolvedPassportExpiry,
    tripEndDate,
    today: new Date().toISOString().slice(0, 10),
  });

  /**
   * Typing a destination on the overview.
   *
   * The country follows from it when the table recognises the place, so the
   * entry-rules lookup has what it needs without a second field to fill.
   */
  /**
   * Choosing a passport from the overview.
   *
   * Picks the one already on file for that country, or creates it. Someone
   * selecting 台灣護照 has told us everything the lookup needs; making them
   * open a sheet to "add" it first would be asking the same question twice.
   */
  const handleSelectPassportCountry = (countryCode: string) => {
    if (!countryCode) return;
    const existing = profilePassports.find(
      (passport) => passport.countryCode === countryCode,
    );
    if (existing) {
      setSelectedPassportId(existing.id);
      return;
    }
    const option = PASSPORT_OPTIONS.find(
      (item) => item.countryCode === countryCode,
    );
    if (!option) return;
    const created = {
      id: `passport_${Date.now().toString(36)}`,
      country: option.displayName,
      countryCode: option.countryCode,
    };
    setUserProfile((profile) => ({
      ...profile,
      passports: [...(profile.passports || []), created],
      defaultPassportId: profile.defaultPassportId || created.id,
    }));
    setSelectedPassportId(created.id);
  };

  const handleDestinationFieldChange = (value: string) => {
    setTripDestination(value);
    const detected = detectDestinationFromTripName(value);
    if (detected) setTravelCountry(detected.country);
  };

  const handleResearchTravelRules = async (selectedId?: string) => {
    const passport = profilePassports.find((item) => item.id === selectedId);
    if (!tripDestination.trim()) throw new Error(t('app.error.noTripDestination'));
    if (!passport?.countryCode) throw new Error(t('app.error.passportCountryCodeRequired'));
    const result = await researchTravelRules({
      tripId: activeDraftId || currentLoadedTripId || undefined,
      destination: tripDestination.trim(),
      passportCountryCode: passport.countryCode,
      startDate: tripStartDate,
      endDate: tripEndDate,
    });
    setTravelRules(result);
    if (result.entry?.actionableItems?.length) {
      setShoppingList((previous) => {
        const merged = mergeTravelRuleActionsIntoShoppingList(
          previous,
          result.entry?.actionableItems || [],
        );
        if (activeDraftId) {
          setDrafts((current) =>
            current.map((draft) =>
              draft.id === activeDraftId
                ? {
                    ...draft,
                    shoppingList: merged,
                    updatedAt: new Date().toISOString(),
                  }
                : draft,
            ),
          );
        }
        return merged;
      });
    }
    return result;
  };

  const handleSaveVisaInfo = (info: VisaInfo) => {
    setVisaInfo(info);
    setOriginCountry(info.origin); // Update user's origin preference
  };

  const handleAddVisaExpense = (info: VisaInfo) => {
    // Instead of adding an expense directly, we add it to the Shopping List (Pre-trip To-Do)
    const newItem: ShoppingItem = {
      id: generateId(),
      name: t('app.label.visaApplication', { visa: info.visaName || t('app.label.visa') }),
      isPurchased: false,
      phase: "pre",
      estimatedAmount: info.feeAmount, // Save Estimated Cost
      estimatedCurrency: info.feeCurrency,
    };

    setShoppingList((prev) => [...prev, newItem]);
    showToast(t('app.toast.visaAddedToTodos'));
  };

  const handleAddCompanion = (name: string) => {
    const newCompanion = { id: generateId(), name };
    setCompanions((prev) => [...prev, newCompanion]);
    showToast(t('app.toast.companionAdded', { name }));
  };

  const handleAddFriendToTrip = (friend: Companion) => {
    setCompanions((prev) => [...prev, friend]);
    showToast(t('app.toast.friendAddedToTrip', { name: friend.name }));
  };

  /**
   * 「這本東京帳冊 我已經刪掉『諮』了 怎麼還出現」.
   *
   * Removing a companion only ever changed this device. The push deliberately
   * never prunes the roster — pruning once deleted somebody minutes after she
   * claimed her invite — so the seat stayed in `trip_members`, and the next
   * read put her back, because the remote roster is taken wholesale. He
   * removed the same person repeatedly and the app undid it every time.
   *
   * The server is told first, and the local list only changes if it agreed.
   * Removing here and failing there is what produced the ghost: a screen that
   * says somebody is gone while every other device, and this one a minute
   * later, says they are not.
   */
  const handleRemoveCompanion = async (id: string) => {
    const tripId = activeDraftId || currentLoadedTripId;

    if (isSyncAvailable() && authUser?.id && tripId) {
      const result = await removeTripMember(tripId, id);
      if (result.status === "error") {
        showToast(t('app.error.companionRemoveFailed', { message: result.message }), "error");
        return;
      }
      /*
        Zero rows is not an error and is not success either.

        `trip_members_write` belongs to the trip's owner, and a delete matching
        nothing reports nothing — so a member tapping 移除 would have seen the
        name vanish and come back. It is also the ordinary case for a seat that
        never reached the cloud, which is why the local removal still happens
        when sync is off entirely.
      */
      if (result.status === "ok" && result.data.removed === 0) {
        showToast(t('app.error.onlyOwnerRemovesCompanions'), "error");
        return;
      }
    }

    setCompanions((prev) => prev.filter((c) => c.id !== id));
    showToast(t('app.toast.companionRemoved'), "error");
  };

  const handleAddShoppingItem = (name: string) => {
    const effectivePhase = currentPhase === "summary" ? "post" : currentPhase;
    setShoppingList((prev) => [
      ...prev,
      {
        id: generateId(),
        name,
        isPurchased: false,
        phase: effectivePhase,
      },
    ]);
    showToast(t('app.toast.shoppingItemAdded'));
  };

  const handleAddReturnShoppingItem = (name: string) => {
    setShoppingList((prev) => [
      ...prev,
      {
        id: generateId(),
        name,
        isPurchased: false,
        phase: "post",
      },
    ]);
    showToast(t('app.toast.returnBuyItemAdded'));
  };

  const handleBatchAddShoppingItems = (
    items: string[],
    targetTripId: string | "new" | "draft",
    newTripName?: string,
    detectedCountry?: string,
  ) => {
    const normalizedItems = items
      .map((item) => ({
        title: item.trim(),
        description: undefined,
        timingText: undefined,
        source: undefined,
      }))
      .filter((item) => item.title);
    const uniqueItems = normalizedItems.filter(
      (item, index, all) =>
        all.findIndex(
          (candidate) =>
            candidate.title.toLowerCase() === item.title.toLowerCase(),
        ) === index,
    );
    const existingNames =
      targetTripId === "draft"
        ? shoppingList
            .filter((item) => item.phase === "pre")
            .map((item) => item.name.trim().toLowerCase())
        : [];
    if (targetTripId === "draft") {
      setShoppingList((previous) => {
        const existingKeys = new Set(
          previous.map((item) => item.name.trim().toLowerCase()),
        );
        const newItems: ShoppingItem[] = uniqueItems
          .filter((item) => !existingKeys.has(item.title.toLowerCase()))
          .map((item) => ({
            id: generateId(),
            name: item.title,
            isPurchased: false,
            phase: "pre",
            description: item.description,
            timingText: item.timingText,
            source: item.source,
          }));
        const merged = [...previous, ...newItems];
        if (activeDraftId) {
          setDrafts((current) =>
            current.map((draft) =>
              draft.id === activeDraftId
                ? {
                    ...draft,
                    shoppingList: merged,
                    updatedAt: new Date().toISOString(),
                  }
                : draft,
            ),
          );
        }
        return merged;
      });
      showToast(t('app.toast.todosAdded', { count: uniqueItems.length }));
      return;
    }
    const newItems: ShoppingItem[] = uniqueItems
      .filter((item) => !existingNames.includes(item.title.toLowerCase()))
      .map((item) => ({
        id: generateId(),
        name: item.title,
        isPurchased: false,
        phase: "pre",
        description: item.description,
        timingText: item.timingText,
        source: item.source,
      }));

    if (targetTripId === "new") {
      const now = new Date().toISOString();
      const newDraftId = generateId();
      const newDraft: TripDraft = {
        id: newDraftId,
        ownerId: userId,
        name: newTripName || "",
        destination: detectedCountry || undefined,
        startDate: "",
        endDate: "",
        expenses: [],
        companions: [],
        shoppingList: newItems,
        travelCountry: detectedCountry || undefined,
        createdAt: now,
        updatedAt: now,
      };
      setDrafts((prev) => [...prev, newDraft]);
      isHydratingTripRef.current = true;
      setActiveDraftId(newDraftId);
      setExpenses([]);
      setCompanions([]);
      setShoppingList(newItems);
      setCurrentLoadedTripId(null);
      setDraftName(newTripName || "");
      setTripStartDate("");
      setTripEndDate("");
      setCurrentPhase("pre");
      setTripDestination("");
      setTravelCountry("");
      setTripScope(undefined);
      setTripTransport(undefined);
      setComparisonCountryCode("");
      setTaxRule(null);
      setVisaInfo(null);
      setTravelRules(undefined);

      // Auto-set Country if detected from AI
      if (detectedCountry) {
        setTripDestination(detectedCountry);
        setTravelCountry(detectedCountry);
        showToast(t('app.toast.countrySet', { country: detectedCountry }));

        // Fetch Tax Rule automatically
        fetchTaxRefundRules(detectedCountry).then((rule) => {
          if (rule) {
            setTaxRule(rule);
            showToast(t('app.toast.taxRuleApplied', { country: detectedCountry }));
          }
        });
        // Trigger Visa Check
        setTimeout(() => setIsVisaModalOpen(true), 1200);
      } else {
        // The scan found no country. The trip's own name often still says
        // where it is going, and leaving the field blank here is what sent
        // people to the entry-rules screen to find nothing.
        const fromName = detectDestinationFromTripName(newTripName || "");
        if (fromName) {
          setTripDestination(destinationLabel(fromName));
          setTravelCountry(fromName.country);
        }
      }

      setViewMode("trip");
      showToast(t('app.toast.tripCreatedWithItems', { count: newItems.length }));
    } else if (drafts.some((draft) => draft.id === targetTripId)) {
      setDrafts((prev) =>
        prev.map((draft) =>
          draft.id === targetTripId
            ? {
                ...draft,
                shoppingList: [...draft.shoppingList, ...newItems],
                updatedAt: new Date().toISOString(),
              }
            : draft,
        ),
      );
      if (activeDraftId === targetTripId) {
        setShoppingList((prev) => [...prev, ...newItems]);
      }
      showToast(t('app.toast.itemsAddedToDraft', { count: newItems.length }));
    } else {
      // Add to historical trip
      setTripHistory((prev) =>
        prev.map((t) => {
          if (t.id === targetTripId) {
            return {
              ...t,
              shoppingList: [...(t.shoppingList || []), ...newItems],
            };
          }
          return t;
        }),
      );
      showToast(t('app.toast.itemsAddedToTrip', { count: newItems.length }));
    }
  };

  const handleRemoveShoppingItem = (id: string) => {
    setShoppingList((prev) => prev.filter((item) => item.id !== id));
  };

  /**
   * Changes one field on one shopping item — quantity, 必買／想買, category.
   *
   * 「購物清單是最需要的」. One handler for every field rather than one per
   * control: a second way to edit the same list is a second answer to 「how
   * many」.
   */
  const handleUpdateShoppingItem = (id: string, patch: Partial<ShoppingItem>) => {
    setShoppingList((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  /**
   * Adds rows read out of screenshots, without adding one twice.
   *
   * 「自動分類、合併重複商品」 — two screenshots of the same bottle are one
   * bottle, and an existing row keeps what it already says: a reading nobody
   * has checked must not overwrite a line the traveller wrote.
   */
  const handleAddShoppingFromScreenshots = (items: ShoppingItem[]) => {
    if (items.length === 0) return;
    let result = { added: 0, merged: 0 };
    setShoppingList((prev) => {
      const outcome = mergeShoppingItems(prev, items);
      result = { added: outcome.added, merged: outcome.merged };
      return outcome.items;
    });
    showToast(result.merged > 0
      ? t('app.toast.itemsAddedAndMerged', { added: result.added, merged: result.merged })
      : t('app.toast.itemsAdded', { count: result.added }));
  };

  const handleTogglePreparationItem = (id: string) => {
    setShoppingList((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, isPurchased: !item.isPurchased } : item,
      ),
    );
  };

  /**
   * Saves a screenshot's places into the trip's collection.
   *
   * 「跟朋友會先把想去的地方列一個表單 … 最後一鍵讓 AI 閱讀目前行程後 再根據收藏
   * 行程的地址去安排行程表排進去」. The second half of that already exists:
   * 補充行程 reads the official itinerary and fits selected saved places into
   * it. What was missing was a way for a screenshot to become one of those
   * saved places, which is all this does.
   *
   * Each place is resolved to a real address here rather than at scheduling
   * time, because 「根據收藏行程的地址」 is the whole point — a collection of bare
   * names cannot be arranged by geography. A name that resolves to nothing is
   * still saved; it simply waits to be linked like any other unlinked place.
   */
  const handleSaveScreenshotPlaces = async (slices: ItinerarySlice[]): Promise<number> => {
    const persistedAnonymousUserId =
      localStorage.getItem("trippie_user_id") || anonymousUserId;
    const saveUserId = authUser?.id || persistedAnonymousUserId;
    const country = tripInspirationContext.destinationCountry || travelCountry || "";
    const city = tripDestination || "";

    const resolvedEntries = await Promise.all(
      slices.map(async (slice) => {
        const query = [slice.placeName || slice.title, city, country]
          .filter(Boolean)
          .join(" ");
        const place = query ? await resolvePlace(query, country || undefined).catch(() => null) : null;
        const photo = place?.placeId ? await fetchPlacePhoto(place.placeId).catch(() => null) : null;
        return [slice.id, {
          placeId: place?.placeId,
          address: place?.address,
          latitude: place?.latitude,
          longitude: place?.longitude,
          photoUrl: photo?.imageUrl,
          // 「筆記我希望以國家。城市 為單位」 — the town has to come off the place,
          // because the trip's own city field is sometimes the country.
          city: place?.city,
          country: place?.country,
          primaryType: place?.primaryType,
        }] as const;
      }),
    );

    const saved = slicesToSavedInspirations(slices, {
      savedByUserId: saveUserId,
      country,
      city,
      makeId: generateId,
      resolved: Object.fromEntries(resolvedEntries),
    });

    setSavedTravelInspirations((current) => mergeScreenshotInspirations(current, saved));
    return saved.length;
  };

  /**
   * Takes places off the want-to-go list.
   *
   * 「另外要可以刪除」. The removal travels: the push prunes ids this device knows
   * the server has, so a place removed here leaves the other traveller's copy
   * too — the list is one list, and a place that only half-disappears is worse
   * than one that never went.
   *
   * The itinerary is untouched. A place already planned into a day stays there;
   * removing it from the shortlist of maybes says nothing about the plan it
   * already became.
   */
  /**
   * Binds a saved place to the map place the traveller picked.
   *
   * 「我還是希望要盡量找到資訊，你不能搜尋嗎？」 — without an identity the entry has
   * no address, no hours, no directions, and the planner can only guess where
   * it is. The name is left as the traveller saved it: 「다곡소님」 is what their
   * screenshot said, and replacing it with Google's spelling would make their
   * own list unrecognisable. Only the identity and the geography are written.
   */
  /**
   * Points a saved place at a map location.
   *
   * 「這邊我做過了 已經重新定位過了 結果沒有儲存」 — the fields it writes are in
   * `applyResolvedPlace`, which is where the rule 「a resolve states what it
   * found and never what it did not」 lives and is tested.
   */
  const handleResolveInspirationPlace = (
    inspirationIds: string[],
    resolved: ResolvedPlaceFields,
    options?: { silent?: boolean },
  ): boolean => {
    const wanted = new Set(inspirationIds);
    /*
      Reported rather than returned silently. 「我剛剛按下去 沒有儲存成功成筆
      記」 — a refusal here closed the picker and changed nothing, which reads
      exactly like having worked.
    */
    if (wanted.size === 0 || !resolved.placeId) return false;
    setSavedTravelInspirations((current) =>
      current.map((inspiration) =>
        wanted.has(inspiration.id) ? applyResolvedPlace(inspiration, resolved) : inspiration));
    // A backfill of twenty places would otherwise raise twenty toasts.
    if (!options?.silent) showToast(t('app.toast.linkedToPlace', { name: resolved.placeName }));
    return true;
  };

  /**
   * Put a saved place back to never having been looked up.
   *
   * 「唉 要全刪了」. The backfill's broken country guard bound Korean saves to
   * American and Canadian businesses, and the offer on the table was to repoint
   * five records by hand or throw the collection away. Neither is necessary:
   * the lookup writes `resolvedPlaceName` and leaves `placeName` alone, so
   * every record still carries the name its owner typed and the notes they
   * wrote. Only the map binding is wrong.
   *
   * So this clears exactly what the lookup wrote and nothing else. It is not a
   * repair and does not guess a country — it restores 「不知道在哪」, which is
   * where these records were before I broke them, and from there the fixed
   * backfill can ask again with a guard that actually applies.
   */
  const handleUnbindInspirationPlaces = (inspirationIds: string[]) => {
    const wanted = new Set(inspirationIds);
    if (wanted.size === 0) return;
    setSavedTravelInspirations((current) =>
      current.map((inspiration) =>
        wanted.has(inspiration.id)
          ? {
              ...inspiration,
              placeId: undefined,
              resolvedPlaceName: undefined,
              formattedAddress: undefined,
              latitude: undefined,
              longitude: undefined,
              /*
                Emptied, never removed.

                `JSON.stringify` omits an undefined key, and the loader used to
                delete any record that came back without a country or a city —
                so this button, whose label promises 「店名和你寫的筆記都留著」,
                destroyed every record it touched on the next reload. The
                loader no longer requires them; these stay as empty strings so
                an older build cannot do it either.
              */
              city: '',
              district: undefined,
              country: '',
              // Cleared too, or the backfill would skip the very records that
              // need asking again.
              placeResolvedAt: undefined,
            }
          : inspiration));
    showToast(t('app.toast.placesUnlinked', { count: wanted.size }));
  };

  /**
   * The refund rule every screen should be reading.
   *
   * 「怎麼都沒跳出可退稅的提示」 — the form asked `taxRule`, which only the country
   * picker fills in, while every refund screen built since reads the grounded
   * research. A trip that was researched rather than picked has one and not the
   * other, so the form stayed silent about a purchase the refund card was
   * already estimating.
   */
  /*
    The trip's areas, computed once from the plan and the collection together.

    「行程就需要也有分顏色 讓用戶知道大行程在哪區」. Clustered here rather than inside
    each screen so one area wears one colour everywhere: a list clustering only
    its own places would give 海雲台 purple on the plan and blue in the
    collection the moment one list holds a place the other does not.
  */
  const tripAreas = useMemo(
    () => buildTripAreas({
      /*
        Read with this country's own conventions. 「你在做分區的時候你要去抓取這個
        旅冊的國家地點 不然會有誤」 — and `tripCountry` falls back to the ticket,
        because a trip built from a boarding pass has no destination field.
      */
      country: tripCountry(
        tripInspirationContext.destinationCountry || travelCountry,
        flightAnchors,
      ),
      itinerary,
      inspirationGroups: selectTripInspirationGroups(tripScopedInspirations, tripInspirationContext),
    }),
    [itinerary, tripScopedInspirations, tripInspirationContext, travelCountry, flightAnchors],
  );

  /*
    The saved places the block planner offers, with the area each one is in.

    Derived from the same groups the areas were built from, so the colour in a
    dropdown is the colour on the card it becomes.
  */
  /*
    The 🏷️ tag for an item on the plan, read off the saved place it came from.

    「早上10點吃拉麵嗎？」 — an itinerary item does not store the tag, and only this
    screen can see both lists. Shared rather than inlined on the one screen that
    first needed it: 「早上有壽司很奇怪」 was the AI adjustment placing a restaurant
    at 10:00, and it could not ask the question the calendar could already
    answer.
  */
  const categoryOfItineraryItem = useCallback((item: ItineraryItem) => {
    const wanted = new Set(item.sourceInspirationIds || []);
    const saved = savedTravelInspirations.find((inspiration) =>
      (item.placeId && inspiration.placeId === item.placeId)
      || wanted.has(inspiration.id)
      || inspiration.sourceNoteIds.some((id) => wanted.has(id)));
    return saved?.category as string | undefined;
  }, [savedTravelInspirations]);

  const blockPlannerPlaces = useMemo(() => {
    const groups = selectTripInspirationGroups(tripScopedInspirations, tripInspirationContext);
    const planned = selectPlannedInspirationGroupIds(groups, itinerary);
    return groups.map((group) => {
      const area = tripAreas.areaOfInspiration(group.id);
      return {
        id: group.id,
        placeName: group.placeName,
        areaLabel: area?.label,
        areaColorIndex: area?.colorIndex,
        alreadyPlanned: planned.has(group.id),
        // The 🏷️ tag, printed beside the name. See `placeCategory`.
        category: group.category,
        // The ward the dropdown groups by — this place's own, not its cluster's.
        district: group.district,
        /*
          Where it is, so 優化動線 can offer a nearer restaurant than the one
          costing a detour. 「能自動由我的收藏清單中推薦取代2的餐廳並列出」 — the
          collection already holds the answer; only the coordinates were not
          being handed over.
        */
        latitude: group.coordinates?.latitude,
        longitude: group.coordinates?.longitude,
        /*
          Why this place was saved, for the picker.

          「這個下拉式選單是不足夠的 應該要 pop up 一個視窗讓用戶滑看筆記跟圖片才會
          知道」 — a dropdown offers names, and the reason somebody saved a place
          is in the note they kept and the photo it came with.
        */
        photoUrl: group.placePhotoUrl,
        notes: group.experienceNotes.map((note) => note.text),
        // Most saves stored no photo; this is how one is found. 「這為啥都沒圖」.
        placeId: group.placeId,
        /*
          Where it is, so a dead stored photo can still be recovered by name.

          This object is rebuilt field by field, which is exactly how this
          project has lost the photo chain before: the picker's thumbnail only
          ever gets what is listed here.
        */
        country: group.country,
        city: group.city,
      };
    });
  }, [tripScopedInspirations, tripInspirationContext, itinerary, tripAreas]);

  /**
   * Fills one block of a day with a saved place.
   *
   * 「讓用戶用下拉式選單的方式來排行程」. The block decides the time and the length;
   * the place brings its own address, coordinates and notes, so the card that
   * appears is the same one the AI planner would have produced — only the
   * choosing was done by hand.
   */
  const handleFillDayBlock = ({ date, time, durationMinutes, placeGroupId }: {
    date: string; time: string; durationMinutes: number; placeGroupId: string;
  }): true | string => {
    const groups = selectTripInspirationGroups(tripScopedInspirations, tripInspirationContext);
    const group = groups.find((entry) => entry.id === placeGroupId);
    if (!group) {
      /*
        Returned as well as toasted. 「這個地點沒有排進去，上面的訊息說明了原
        因」 — the sheet was pointing at a toast behind it, which is the same
        failure as before wearing a politer sentence. The reason travels with
        the refusal now, so the sheet can say it where the tap happened.
      */
      const reason = t('app.error.placeMissingRefresh');
      showToast(reason, "error");
      return reason;
    }

    const item = {
      ...inspirationGroupToItineraryItem(group, generateId, date),
      time,
      durationMinutes,
    };
    /*
      Committed, not just shown.

      「我在行程表下方改行程 上方的行程表不會同步」. This was `setItinerary`
      alone — React state and nothing else — while every other itinerary
      change in this file goes through `commitItinerary`. The stop appeared,
      the toast said 已排入, and the next time the itinerary was re-seeded from
      the draft （opening the trip, a cloud reconcile, a reload） it was gone.
      A write nobody persisted is a write that only existed on the way past.
    */
    /*
      「但下方行程表沒有照時間順序」 — on a day already arranged by hand, a new
      item with no `sortOrder` is deliberately placed after the arranged ones.
      Right for a stop with no time; wrong for one the planner just put in the
      10:00 block, where the time is the thing that was chosen.
    */
    if (!commitItinerary(placeNewStopByTime([...itinerary, item], item.id))) {
      /*
        Two different problems wore the same sentence. 「依然無法」 — the stop
        did not go in, twice, with nothing on screen distinguishing 「this
        device is full」 from 「this screen is not editing a trip」.
      */
      const reason = activeDraftId
        ? t('app.error.itinerarySaveFailedStorage')
        : t('app.error.noOpenTrip');
      showToast(reason, "error");
      return reason;
    }
    showToast(t('app.toast.scheduledAt', { time, name: group.placeName }));
    return true;
  };

  /**
   * A slot filled with a name, when nothing saved fits it.
   *
   * 「下拉式選單要讓用戶也可以手動新增」. The item carries no placeId and no
   * coordinates, and that is left visible rather than patched over: the
   * transport card will say it cannot compute travel time and the card will
   * offer to link a map location. Resolving a typed string to a place behind
   * the traveller's back is how a morning gets planned around the wrong
   * building with nothing on screen admitting it.
   */
  /** Puts one day's cards back into clock order. No time is touched. */
  const handleSortDayByTime = (date: string) => {
    const sorted = sortDayByTime(itinerary, date);
    if (!sorted.changed) return;
    if (!commitItinerary(sorted.items)) {
      showToast(t('app.error.reorderNotSaved'), "error");
      return;
    }
    showToast(t('app.toast.dayReorderedByTime'));
  };

  const handleFillDayBlockManually = ({ date, time, durationMinutes, title }: {
    date: string; time: string; durationMinutes: number; title: string;
  }) => {
    // Persisted like the one above, and for the same reason.
    const typedId = generateId();
    const committed = commitItinerary(placeNewStopByTime([...itinerary, {
      id: typedId,
      date,
      time,
      durationMinutes,
      title,
      location: title,
      notes: "",
      type: "ACTIVITY" as const,
    }], typedId));
    if (!committed) {
      showToast(activeDraftId
        ? t('app.error.itinerarySaveFailed')
        : t('app.error.noOpenTrip'), "error");
      return;
    }
    showToast(t('app.toast.scheduledAt', { time, name: title }));
  };

  /**
   * Creates the trip the brief describes, through the path trips are already
   * created by — no second save route, so currency, members and the cloud
   * push keep their single home.
   *
   * No companions are invented from 「2 人」. That is a fact about the plan,
   * not two people with names, and a traveller called 「旅伴 1」 would land in
   * the ledger's split and have to be explained to whoever is really there.
   */
  const handleGenerateFromBrief = (
    brief: TripPlanBrief,
    proposal?: import("./services/itineraryPlanningService").TripInspirationProposal,
  ) => {
    setIsPlanBriefOpen(false);
    setTripSetupMode("create");
    const setup = briefToTripSetup(brief);
    void handleSubmitTripSetup(
      { ...setup, currency: tripCurrency || "TWD", companions: [] },
      brief,
    ).then(() => {
      /*
        「勾選開車 是不是成立旅程的時候 提醒事項就要有要換台灣的駕照日譯本」.

        Seeded at creation and not on the day, because the translation is
        issued in Taiwan: a reminder that arrives after departure is about
        something that can no longer be done.

        After the trip exists, so it lands on the new trip's list rather than
        on whichever one was open a moment ago — the mistake this night
        already found once, in the flights.
      */
      const driving = drivingPreparationFor(brief, setup.destination);
      if (driving) handleBatchAddShoppingItems([driving.item], "draft");

      /*
        And what the plan itself requires booking ahead.

        Derived from the schedule by `withRequiredPreparation`, the same rule
        the activity planner has always used — so 「teamLab 要先買票」 reaches
        旅程準備度 on the trip it belongs to, instead of being something the
        traveller finds out at the door.
      */
      const planTasks = (proposal?.preparation || [])
        .map((task) => task.name)
        .filter(Boolean);
      if (planTasks.length) handleBatchAddShoppingItems(planTasks, "draft");

      /*
        And the plan the traveller just accepted, through the path that already
        writes an accepted plan. 「P0 — AI 生成沒有產生日程」 — the trip was created
        and the brief stored, and nothing ever turned it into days.
      */
      if (proposal) void handleAcceptAiProposal(proposal, "append");
    });
  };

  const resolvedTaxRule = useMemo(
    () => effectiveTaxRule(taxRule, travelRules, tripDestination || travelCountry),
    [taxRule, travelRules, tripDestination, travelCountry],
  );

  /**
   * Saves a place the traveller searched for themselves.
   *
   * 「這裡要有可以手動加入的功能」 — the collection could only be filled from a
   * screenshot, so a place somebody simply knows about had to be screenshotted
   * first. It lands in the same store, folded against what is already there so
   * adding a place twice does not list it twice.
   */
  const handleAddSavedPlace = (resolved: {
    placeId: string; placeName: string; address?: string; latitude?: number; longitude?: number;
    city?: string; country?: string;
  }) => {
    const savedByUserId =
      authUser?.id || localStorage.getItem("trippie_user_id") || anonymousUserId;
    /*
      Where Google says this place is, before where the trip says it is.

      「這個我手動加入的景點」 read 「日本・日本」. The save took its town from
      `tripDestination`, and on a trip built from a boarding pass that field
      holds whatever destination detection wrote — which for this one was the
      country, so the city and the country were the same word.

      `docs/PRODUCT.md` already settles the ownership: Places owns a place's
      identity. The trip is what to fall back on when Google says nothing.
    */
    const saved = manualInspirationFrom(resolved, {
      savedByUserId,
      country:
        resolved.country ||
        tripInspirationContext.destinationCountry ||
        travelCountry ||
        "",
      city: resolved.city || tripDestination || "",
      makeId: generateId,
    });

    /*
      Said as it happened.

      「我剛剛加入 今半別館 無法加入」 — a place already in the collection merges
      into the record that is there, which is right, and the screen said 已加入
      收藏 anyway. Nothing appeared, so from where he was sitting the add had
      failed. Two outcomes, two sentences.
    */
    const held = alreadySaved(savedTravelInspirations, saved);
    setSavedTravelInspirations((current) =>
      mergeScreenshotInspirations(current, [saved]));
    showToast(held
      ? t('app.toast.alreadySaved', { name: resolved.placeName })
      : t('app.toast.savedPlace', { name: resolved.placeName }));
  };

  const handleRemoveInspirations = (inspirationIds: string[]) => {
    const removing = new Set(inspirationIds);
    if (removing.size === 0) return;
    /*
      Written down before the list changes, so the deletion outlives this
      screen. A trip that is not open cannot prune its own rows, and the next
      sync of the trip these places belong to replaces the shelf with the
      server's copy. See `deletedSavedPlaces`.
    */
    rememberDeletedSavedPlaces(
      savedTravelInspirations.filter((inspiration) => removing.has(inspiration.id)));
    setSavedTravelInspirations((current) =>
      current.filter((inspiration) => !removing.has(inspiration.id)));
  };

  /**
   * 「並且像代辦清單 要可以打勾的」, written where the trip can see it.
   *
   * On the itinerary item rather than on this device: a trip hydrates from the
   * cloud on every open, so a tick kept locally was invisible to the
   * traveller's other phone and to whoever they are travelling with — who
   * could buy the same ticket again.
   */
  const handleToggleTicketBought = (itemId: string, bought: boolean) => {
    setItinerary((current) => {
      const nextItinerary = current.map((item) =>
        item.id === itemId ? { ...item, ticketBought: bought } : item,
      );
      setDrafts((draftsCurrent) =>
        draftsCurrent.map((draft) =>
          draft.id === activeDraftId
            ? { ...draft, itinerary: [...nextItinerary], updatedAt: new Date().toISOString() }
            : draft,
        ),
      );
      return nextItinerary;
    });
  };

  const handleUpdateItineraryItem = (
    id: string,
    /*
      `notes` is here because 「淺草寺啊啥的 應該要讓我點擊可以寫下日記」 — a stop
      with no bill had nowhere to hold what happened there, and the field it
      belongs in already existed and already syncs.
    */
    updates: Partial<Pick<ItineraryItem, "date" | "isCompleted" | "time" | "durationMinutes" | "notes" | "rating" | "photos">>,
  ) => {
    setItinerary((current) => {
      const nextItinerary = current.map((item) =>
        item.id === id ? { ...item, ...updates } : item,
      );
      setDrafts((draftsCurrent) =>
        draftsCurrent.map((draft) =>
          draft.id === activeDraftId
            ? {
                ...draft,
                itinerary: [...nextItinerary],
                updatedAt: new Date().toISOString(),
              }
            : draft,
        ),
      );
      return nextItinerary;
    });
  };

  /**
   * Removes one itinerary item. Mirrors handleUpdateItineraryItem: the draft is
   * updated in the same pass, and the existing drafts effect persists it, so the
   * deletion survives a reload. Nothing outside this trip's itinerary is touched —
   * Saved Inspiration and the community post it came from are untouched, even when
   * the item still carries their provenance references.
   */
  const handleDeleteItineraryItem = (id: string) => {
    setItinerary((current) => {
      const nextItinerary = current.filter((item) => item.id !== id);
      if (nextItinerary.length === current.length) return current;
      setDrafts((draftsCurrent) =>
        draftsCurrent.map((draft) =>
          draft.id === activeDraftId
            ? {
                ...draft,
                itinerary: [...nextItinerary],
                updatedAt: new Date().toISOString(),
              }
            : draft,
        ),
      );
      return nextItinerary;
    });
  };

  const handleSaveItineraryItem = (item: ItineraryItem) => {
    setItinerary((current) => {
      const nextItem = itineraryFormItem
        ? current.find((existing) => existing.id === item.id)
          ? {
              ...item,
              id: item.id,
              isCompleted:
                current.find((existing) => existing.id === item.id)
                  ?.isCompleted === true,
            }
          : item
        : { ...item, id: generateId(), isCompleted: false };
      const nextItinerary = itineraryFormItem
        ? current.map((existing) =>
            existing.id === item.id ? { ...existing, ...nextItem } : existing,
          )
        : [...current, nextItem];
      setDrafts((draftsCurrent) =>
        draftsCurrent.map((draft) =>
          draft.id === activeDraftId
            ? {
                ...draft,
                itinerary: [...nextItinerary],
                updatedAt: new Date().toISOString(),
              }
            : draft,
        ),
      );
      return nextItinerary;
    });
    setItineraryFormItem(undefined);
  };

  const handleApplyItineraryProposal = (proposalItems: ItineraryItem[]) => {
    setItinerary((current) => {
      const existingKeys = new Set(
        current.map((item) =>
          `${item.date || ""}|${item.time}|${item.location || item.title}`.toLowerCase(),
        ),
      );
      const additions = proposalItems
        .filter(
          (item) =>
            !existingKeys.has(
              `${item.date || ""}|${item.time}|${item.location || item.title}`.toLowerCase(),
            ),
        )
        .map((item) => ({ ...item, id: generateId(), isCompleted: false }));
      const next = [...current, ...additions];
      setDrafts((draftsCurrent) =>
        draftsCurrent.map((draft) =>
          draft.id === activeDraftId
            ? { ...draft, itinerary: next, updatedAt: new Date().toISOString() }
            : draft,
        ),
      );
      return next;
    });
    showToast(t('app.toast.itinerarySuggestionApplied'));
  };

  /**
   * Adds the items a parsed booking screenshot became.
   *
   * Deduplicated on the same key as the proposal path, so uploading the same
   * confirmation twice does not put two check-ins on the same night. The ids
   * arrive already generated by the card; they are regenerated here anyway so
   * every itinerary item in this app comes from the same generator.
   */

  /**
   * Keeps the airport transfer in step with the flights and the stays.
   *
   * Built once at booking time before, so entering a landing afterwards did
   * nothing and the only way to see the card was to delete the stay and add it
   * again. Derived here instead, the way flight anchors already derive their
   * own cards.
   *
   * The route estimate is fetched once per airport-and-hotel pair and kept in a
   * ref, so editing a time re-derives the card without asking Google again.
   */
  const transferEstimatesRef = useRef(new Map<string, TransferEstimate>());
  const [transferEstimateVersion, setTransferEstimateVersion] = useState(0);

  const transferPairList = useMemo(
    () => transferPairs(flightArrivals(flightAnchors), staysFromItinerary(itinerary)),
    [flightAnchors, itinerary],
  );

  /*
    The trip's fixed points, for the planner.

    「要先確定航班與住宿地點 才能相應依據這兩個點做規劃」. Derived from the
    itinerary the same way the airport transfer is, rather than stored again —
    a second copy of where somebody sleeps is a second thing that can disagree
    with the first.
  */
  const planningStays = useMemo(() => staysFromItinerary(itinerary), [itinerary]);

  /** Takes the traveller to the cards that collect flights and stays. */
  const openAnchorCards = () => {
    setWorkspaceSection("planning");
    // The flight and stay cards are the first two on that screen; landing at
    // the top is landing on them.
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const estimateKeyFor = (pair: { arrival: { airport?: string }; stay: { name: string; address?: string } }) =>
    `${pair.arrival.airport || ""}→${pair.stay.name}`;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      for (const pair of transferPairList) {
        const key = estimateKeyFor(pair);
        if (transferEstimatesRef.current.has(key)) continue;
        // Recorded before the request so a slow answer does not cause a second
        // one on the next render.
        transferEstimatesRef.current.set(key, {});
        try {
          const response = await fetch("/api/stays/arrival-plan", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              hotel: [pair.stay.name, pair.stay.address].filter(Boolean).join(" "),
              airport: pair.arrival.airport,
              airportLatitude: pair.arrival.latitude,
              airportLongitude: pair.arrival.longitude,
            }),
          });
          if (!response.ok || cancelled) continue;
          const plan = await response.json() as TransferEstimate;
          transferEstimatesRef.current.set(key, plan);
          if (!cancelled) setTransferEstimateVersion(version => version + 1);
        } catch {
          // No estimate: the card still appears, without a duration on it.
        }
      }
    })();
    return () => { cancelled = true; };
  }, [transferPairList]);

  useEffect(() => {
    if (transferPairList.length === 0) return;
    setItinerary(current => {
      const withTransfers = reconcileTransfers(
        current,
        transferPairList,
        key => transferEstimatesRef.current.get(key),
        estimateKeyFor,
      );
      // A check-in still on the uninformed default moves to when they will
      // actually reach the door. One the traveller has moved is a decision,
      // and re-deriving it on every flight edit would quietly undo them.
      //
      // The same array comes back when nothing moved. This effect depends on a
      // value derived from the itinerary, so returning a fresh array
      // unconditionally re-runs it forever — which is exactly what a hung test
      // run caught.
      let movedAny = false;
      const withCheckIns = withTransfers.map(item => {
        if (!isCheckInItem(item)) return item;
        const pair = transferPairList.find(candidate => candidate.stay.checkInDate === item.date);
        if (!pair) return item;
        const moved = checkInTimeFromArrival(
          item.time,
          pair.arrival.time,
          transferEstimatesRef.current.get(estimateKeyFor(pair))?.travelSeconds,
        );
        if (!moved) return item;
        movedAny = true;
        return { ...item, time: moved };
      });
      return movedAny ? withCheckIns : withTransfers;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transferPairList, transferEstimateVersion]);

  /**
   * Takes the traveller from a night with no room to the card that adds one.
   *
   * The stay card lives further down the same screen, so this is a scroll
   * rather than a navigation — landing them on the card with both entry
   * points already visible.
   */
  const scrollToStayCard = () => {
    document.getElementById("stay-card")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const handleAddStayItems = (stayItems: ItineraryItem[]) => {
    setItinerary((current) => {
      const existingKeys = new Set(
        current.map((item) =>
          `${item.date || ""}|${item.time}|${item.title}`.toLowerCase(),
        ),
      );
      const additions = stayItems
        .filter(
          (item) =>
            !existingKeys.has(
              `${item.date || ""}|${item.time}|${item.title}`.toLowerCase(),
            ),
        )
        .map((item) => ({ ...item, id: generateId(), isCompleted: false }));
      if (additions.length === 0) return current;
      const next = [...current, ...additions];
      setDrafts((draftsCurrent) =>
        draftsCurrent.map((draft) =>
          draft.id === activeDraftId
            ? { ...draft, itinerary: next, updatedAt: new Date().toISOString() }
            : draft,
        ),
      );
      return next;
    });
    showToast(t('app.toast.stayAdded'));
  };

  /**
   * Phase 3B: accept only into an empty official itinerary. The existing draft
   * store remains the single source of truth; Phase 3C owns non-empty merges.
   */
  const handleAcceptAiProposal = async (
    proposal: import("./services/itineraryPlanningService").TripInspirationProposal,
    mode: import("./services/itineraryAcceptance").ItineraryAcceptanceMode,
  ): Promise<ProposalAcceptanceResult> => {
    if (mode !== "append") return { ok: false, error: t('app.error.onlyEmptyItineraryWritable') };
    if (itinerary.length > 0) return { ok: false, error: t('app.error.itineraryNotEmpty') };
    if (!activeDraftId) return { ok: false, error: t('app.error.draftMissing') };

    // Best effort, and deliberately before the write so one storage call still
    // persists everything. A lookup that fails or is rejected simply leaves that
    // item as text-only; it never blocks acceptance.
    const { proposal: enriched } = await enrichProposalPlaces(proposal, {
      destination: tripDestination,
      destinationCountry:
        tripDestinationDraft?.destinationCountry || travelCountry,
      destinationLatitude: tripDestinationCoordinates?.latitude,
      destinationLongitude: tripDestinationCoordinates?.longitude,
    }).catch(() => ({ proposal }));

    const accepted = buildAcceptedItineraryItems(enriched, generateId);
    const nextItinerary = [...accepted];
    const nextDrafts = drafts.map((draft) => draft.id === activeDraftId
      ? { ...draft, itinerary: nextItinerary, updatedAt: new Date().toISOString() }
      : draft);
    if (!nextDrafts.some((draft) => draft.id === activeDraftId)) {
      return { ok: false, error: t('app.error.draftMissing') };
    }

    // Persist before changing the visible state so a storage failure leaves the
    // proposal available for retry and never reports a false success.
    if (writeDraftStore(nextDrafts, activeDraftId).saved === false) {
      return { ok: false, error: t('app.error.proposalSaveFailed') };
    }

    setItinerary(nextItinerary);
    setDrafts(nextDrafts);
    return { ok: true, addedCount: accepted.length, skippedDuplicateCount: 0 };
  };

  /**
   * Applies a confirmed AI adjustment to the official itinerary.
   *
   * Only ever called from 「套用這些調整」 — generating a diff never reaches here.
   * The write is the same canonical path acceptance uses: one persisted draft,
   * persisted before the visible state moves, so a storage failure reports a
   * failure rather than a half-applied plan.
   */
  const handleApplyItineraryAdjustment = async (
    proposal: ItineraryAdjustmentProposal,
  ): Promise<AdjustmentApplyResult> => {
    if (!activeDraftId) return { ok: false, error: t('app.error.draftMissing') };
    if (proposal.changes.length === 0) return { ok: false, error: t('app.error.proposalEmpty') };

    // Newly suggested places go through the same best-effort Places resolution as
    // an accepted proposal. Existing items are never re-resolved: they already own
    // their identity. A failed lookup leaves the addition as text-only.
    const additions = proposal.changes.filter((change) => change.type === "add" && change.proposedItem);
    let enrichedProposal = proposal;
    if (additions.length > 0) {
      const { proposal: enriched } = await enrichProposalPlaces(
        { days: [{ date: tripStartDate || "", items: additions.map((change) => change.proposedItem!) }], warnings: [] },
        {
          destination: tripDestination,
          destinationCountry:
            tripDestinationDraft?.destinationCountry || travelCountry,
          destinationLatitude: tripDestinationCoordinates?.latitude,
          destinationLongitude: tripDestinationCoordinates?.longitude,
        },
      ).catch(() => ({
        proposal: null as import("./services/itineraryPlanningService").TripInspirationProposal | null,
      }));

      if (enriched) {
        const enrichedById = new Map(enriched.days.flatMap((day) => day.items).map((item) => [item.id, item]));
        enrichedProposal = {
          ...proposal,
          changes: proposal.changes.map((change) =>
            change.type === "add" && change.proposedItem
              ? { ...change, proposedItem: enrichedById.get(change.proposedItem.id) || change.proposedItem }
              : change,
          ),
        };
      }
    }

    const result = applyItineraryAdjustment(
      itinerary,
      enrichedProposal,
      generateId,
      /*
        The notes saved with each place, so a card the AI scheduled arrives with
        them: 「之後建立行程時也要顯示筆記」. Matched by inspiration id, which is
        what the proposal carries — a name would match the wrong save whenever
        two places share one.
      */
      (inspirationIds) => {
        const wanted = new Set(inspirationIds);
        const notes = savedTravelInspirations
          .filter((inspiration) =>
            inspiration.sourceNoteIds.some((id) => wanted.has(id)) ||
            wanted.has(inspiration.id) ||
            wanted.has(inspiration.sourceSliceId))
          .flatMap((inspiration) => inspiration.notes);
        // One line per distinct piece of advice, however many saves carried it.
        const seen = new Set<string>();
        return notes.filter((note) => {
          const key = note.text.trim();
          if (!key || seen.has(key)) return false;
          seen.add(key);
          return true;
        });
      },
    /*
      Read with this trip's own conventions when the additions are grouped onto
      their area's day. 「你在做分區的時候你要去抓取這個旅冊的國家地點 不然會有誤」.
    */
    tripCountry(
      tripInspirationContext.destinationCountry || travelCountry,
      flightAnchors,
    ),
    // So a restaurant the AI moved lands at a mealtime. 「早上有壽司很奇怪」.
    categoryOfItineraryItem,
  );
    const nextItinerary = result.items;
    const nextDrafts = drafts.map((draft) => draft.id === activeDraftId
      ? { ...draft, itinerary: nextItinerary, updatedAt: new Date().toISOString() }
      : draft);
    if (!nextDrafts.some((draft) => draft.id === activeDraftId)) {
      return { ok: false, error: t('app.error.draftMissing') };
    }

    if (writeDraftStore(nextDrafts, activeDraftId).saved === false) {
      return { ok: false, error: t('app.error.itineraryUnchangedRetry') };
    }

    setItinerary(nextItinerary);
    setDrafts(nextDrafts);
    return {
      ok: true,
      addedCount: result.addedCount,
      movedCount: result.movedCount,
      updatedCount: result.updatedCount,
      removedCount: result.removedCount,
      pinnedConflictCount: result.pinnedConflictCount,
    };
  };

  /**
   * AI additions waiting on the traveller, shown green inside the itinerary.
   * Deliberately local state: nothing here is part of the trip or persisted
   * until one is ticked, and a reload is allowed to forget them.
   */
  const [pendingSuggestions, setPendingSuggestions] = useState<
    Array<{ id: string; mode: ItineraryAdjustmentProposal["mode"]; change: ItineraryAdjustmentChange }>
  >([]);
  // What the write would resolve each suggested name to, keyed by that name.
  const [suggestionPreviews, setSuggestionPreviews] = useState<Map<string, PlacePreview>>(new Map());

  // A suggestion belongs to the trip it was proposed for. Switching drafts must
  // never leave another trip's suggestions sitting in this one's timeline.
  useEffect(() => {
    setPendingSuggestions([]);
    setSuggestionPreviews(new Map());
  }, [activeDraftId]);

  const handleProposeSuggestions = (proposal: ItineraryAdjustmentProposal) => {
    const additions = proposal.changes.filter(
      (change) => change.type === "add" && change.proposedItem,
    );
    setPendingSuggestions(
      additions.map((change) => ({
        id: change.proposedItem!.id || generateId(),
        mode: proposal.mode,
        change,
      })),
    );
    // Whether these names are places, asked before the traveller decides.
    //
    // 「廣安里海景早午餐咖啡廳」 is a description, not a business, so no map
    // has it — and accepted it became a card with no address, no photo and no
    // hours. It looked identical to a real suggestion right up until it was in
    // the itinerary. The same lookup the write performs runs here instead, and
    // what it finds is on the card.
    setSuggestionPreviews(new Map());
    const names = additions
      .map((change) => change.proposedItem?.placeName || "")
      .filter(Boolean);
    if (names.length === 0) return;
    void previewPlaceResolution(names, {
      destination: tripDestination,
      destinationCountry:
        tripDestinationDraft?.destinationCountry || travelCountry,
      destinationLatitude: tripDestinationCoordinates?.latitude,
      destinationLongitude: tripDestinationCoordinates?.longitude,
    })
      .then(setSuggestionPreviews)
      .catch(() => undefined);
  };

  /**
   * Ticking one suggestion. It goes through the same apply path a confirmed
   * adjustment uses — place enrichment, pinned-conflict handling and the draft
   * writer included — carrying only that single change.
   */
  const handleAcceptSuggestion = async (suggestionId: string): Promise<string | null> => {
    const pending = pendingSuggestions.find((entry) => entry.id === suggestionId);
    if (!pending) return null;
    const result = await handleApplyItineraryAdjustment({
      mode: pending.mode,
      changes: [pending.change],
      summary: "",
      warnings: [],
    });
    if (!result.ok) {
      return result.error || t('app.error.addToItineraryFailed');
    }
    setPendingSuggestions((current) => current.filter((entry) => entry.id !== suggestionId));
    return null;
  };

  const handleDismissSuggestion = (suggestionId: string) => {
    setPendingSuggestions((current) => current.filter((entry) => entry.id !== suggestionId));
  };

  const pendingSuggestionCards: PendingItinerarySuggestion[] = pendingSuggestions.map(
    ({ id, change }) => {
      const name = change.proposedItem?.placeName || "";
      const preview = suggestionPreviews.get(name.trim());
      return {
        id,
        date: change.toDate,
        time: change.toTime || change.proposedItem?.suggestedStartTime,
        placeName: name || t('app.label.aiSuggestedPlan'),
        durationMinutes: change.proposedItem?.durationMinutes,
        note: change.proposedItem?.note,
        reason: change.reason,
        address:
          preview?.resolved?.address ||
          preview?.resolved?.resolvedPlaceName ||
          change.proposedItem?.address,
        // Only ever true once the lookup has answered. While it is still in
        // flight the card simply says nothing, rather than accusing a real
        // place of not existing.
        unresolved: preview ? Boolean(preview.rejection) : false,
        source: change.proposedItem?.source === "saved_inspiration" ? "saved_inspiration" : "ai_suggestion",
      };
    },
  );

  /**
   * Toggles the user's pin and persists it immediately through the canonical
   * draft path. Pinning only protects the item from AI adjustment; manual edit
   * and delete are unaffected.
   */
  const handleTogglePin = (itemId: string, nextPinned: boolean) => {
    const next = itinerary.map((item) =>
      item.id === itemId
        ? { ...item, isPinned: nextPinned ? true : undefined }
        : item,
    );
    commitItinerary(next);
    /*
      Say that it happened.

      「這是ＡＩ排的行程」 — a day showed 「固定」 on a restaurant he had not
      deliberately pinned, and a full trace found that the pin button is the
      only thing in the app that can set it. So it was a tap: an 11px icon
      with no label, in the cramped action row beside the ⋯ menu, writing a
      state whose only consequence appears on another screen.
      A pin that announces itself is one the next tap can undo.
    */
    const pinned = itinerary.find((item) => item.id === itemId);
    const name = pinned?.location?.trim() || pinned?.title?.trim() || t('app.label.thisStop');
    showToast(nextPinned ? t('app.toast.stopPinned', { name }) : t('app.toast.stopUnpinned', { name }));
  };

  /**
   * Commits a drag: a reorder within a day, or a move to another day.
   *
   * Writes through the same canonical draft path everything else uses — there is
   * no separate ordering store. The persist happens before the visible state
   * moves, and a storage failure leaves both the state and the disk exactly as
   * they were, so the card springs back rather than showing an order that was
   * never saved.
   */
  /** Persists an itinerary change through the canonical draft path. */
  const commitItinerary = (nextItinerary: ItineraryItem[]): boolean => {
    /*
      No open draft means there is nothing to write into, and every caller
      here reported that as 「行程儲存失敗」 — which names the wrong problem.
      Storage is fine; the screen is looking at a trip that is not the one
      being edited. Logged so the two can be told apart from a console.
    */
    if (!activeDraftId) {
      console.error('commitItinerary: no active draft to write into.');
      return false;
    }
    const nextDrafts = drafts.map((draft) => draft.id === activeDraftId
      ? { ...draft, itinerary: nextItinerary, updatedAt: new Date().toISOString() }
      : draft);
    if (!nextDrafts.some((draft) => draft.id === activeDraftId)) return false;

    // Persist before the visible state moves, so a storage failure leaves both
    // the screen and the disk exactly as they were. Reported, not thrown: see
    // `writeDraftStore`.
    if (writeDraftStore(nextDrafts, activeDraftId).saved === false) return false;

    setItinerary(nextItinerary);
    setDrafts(nextDrafts);
    return true;
  };

  /**
   * Commits a drag: a reorder within a day, or a move to another day.
   *
   * A drag changes card order only. It never edits a time — the itinerary is a
   * journey list, not a calendar, and inventing times mid-drag is exactly what
   * 「重新安排時間」 exists to do explicitly instead.
   */
  const handleReorderItinerary = (
    itemId: string,
    target: { toIndex: number } | { toDate: string; toIndex?: number },
  ): boolean => {
    if (!activeDraftId) return false;
    const result = "toDate" in target
      ? moveItemToDay(itinerary, itemId, target.toDate, target.toIndex)
      : reorderWithinDay(itinerary, itemId, target.toIndex);
    return result.changed ? commitItinerary(result.items) : false;
  };

  /**
   * A drag that changed an activity's start time. Later activities on the same
   * day move with it, keeping the gaps the user already had.
   */
  const handleRescheduleItem = (
    itemId: string,
    newStartMinutes: number,
  ): { ok: boolean; pushedLate?: boolean; startTime?: string } => {
    if (!activeDraftId) return { ok: false };
    const moved = itinerary.find((entry) => entry.id === itemId);
    const ordered = orderItemsForDay(itemsForDay(itinerary, moved?.date));
    const result = rescheduleFromItem(ordered, itemId, newStartMinutes, { isFixed: isFixedItem });
    if (!result.changed) return { ok: false };

    const byId = new Map(result.items.map((entry) => [entry.id, entry]));
    const next = itinerary.map((entry) => byId.get(entry.id) || entry);
    return commitItinerary(next)
      ? { ok: true, pushedLate: result.pushedLate, startTime: result.startTime }
      : { ok: false };
  };

  /**
   * Writes a fixed-event adjustment the user confirmed. A fixed event is never
   * moved by it — `applyFixedEventAdjustment` refuses that even if asked.
   */
  /**
   * Changes how long an activity takes, moving what it would now run into.
   *
   * 「後面行程就需要回避掉已經被 book 的時間」 — a brunch stretched from one hour
   * to three cannot leave the 10:15 after it sitting inside the new span.
   */
  const handleChangeItemDuration = (itemId: string, durationMinutes: number): boolean => {
    if (!activeDraftId) return false;
    const moved = itinerary.find((entry) => entry.id === itemId);
    const ordered = orderItemsForDay(itemsForDay(itinerary, moved?.date));
    const result = applyDurationChange(ordered, itemId, durationMinutes, { isFixed: isFixedItem });
    if (!result.changed) return false;
    const byId = new Map(result.items.map((entry) => [entry.id, entry]));
    return commitItinerary(itinerary.map((entry) => byId.get(entry.id) || entry));
  };

  const handleApplyFixedAdjustment = (adjustment: FixedEventAdjustment): boolean => {
    if (!activeDraftId) return false;
    const result = applyFixedEventAdjustment(itinerary, adjustment);
    return result.changed ? commitItinerary(result.items) : false;
  };

  /**
   * 「重新安排時間」 — rewrites one day's times to follow the current card order,
   * using the same scheduler the AI planner uses. Only ever runs when the user
   * asks for it.
   */
  const handleResequenceDayTimes = (date?: string): boolean => {
    if (!activeDraftId) return false;
    const ordered = orderItemsForDay(itemsForDay(itinerary, date));
    const result = resequenceDayTimes(ordered);
    if (!result.changed) return false;

    const byId = new Map(result.items.map((entry) => [entry.id, entry]));
    return commitItinerary(itinerary.map((entry) => byId.get(entry.id) || entry));
  };

  const handlePurchaseShoppingItem = (item: ShoppingItem) => {
    // Default category based on phase logic (assuming item.phase matches context)
    let defaultCat = Category.SHOPPING;
    if (item.phase === "pre") defaultCat = Category.SHOPPING_PRE;
    /*
      The structured action type first, the word second.

      This used to be `item.name.includes("簽證")` alone — a substring of a
      title that the entry-rules lookup writes in the traveller's own language.
      An English row says "Apply for a visa" and the category silently fell
      back to 購物, filing a visa fee under shopping. `travelRuleActionType` is
      written by the same lookup and says what the row is; the word stays as a
      fallback for rows created by hand or before that field existed, and is
      matched in both languages.
    */
    // i18n-data: a fallback matcher for rows written before travelRuleActionType
    if (item.travelRuleActionType === "visa_or_eta" || /簽證|\bvisa\b/i.test(item.name)) {
      defaultCat = Category.VISA;
    }
    if (item.phase === "post") defaultCat = Category.SOUVENIR;

    setInitialFormCategory(defaultCat);
    setInitialFormDescription(item.name);
    // Auto-fill amount/currency if available (e.g. from Visa info)
    if (item.estimatedAmount) setInitialFormAmount(item.estimatedAmount);
    if (item.estimatedCurrency) setInitialFormCurrency(item.estimatedCurrency);

    setFormLinkedItemId(item.id);
    // A shopping item carries its own stage; the expense belongs with it.
    setExpenseFormPhase(item.phase === "summary" ? "post" : item.phase);
    setIsFormOpen(true);
  };

  const handleSaveExpense = (
    data: Omit<Expense, "id">,
    linkedItemId?: string,
  ) => {
    if (editingExpense) {
      // Proposal mode never writes: the edited values are turned into a list of
      // changes for the creator to approve.
      if (isProposalMode) {
        // Everything the form can produce is offered; the service keeps only
        // the fields a proposal is allowed to carry.
        const proposal = buildExpenseProposal(editingExpense, {
          amount: data.amount,
          beneficiaries: data.beneficiaries,
          splitMethod: data.splitMethod,
          splitAllocations: data.splitAllocations,
        });
        if (!Object.keys(proposal.changes).length) {
          showToast(t('app.error.noProposalChanges'), "error");
          return;
        }
        /*
          What they wrote, or the neutral sentence when they wrote nothing.

          「這個分帳建議沒有留言區可以寫留言」 — every proposal used to arrive
          saying the same thing, so the creator approving it had the numbers and
          no reason. The note field in proposal mode is that reason; it is never
          written onto the bill, because a proposal writes nothing.
        */
        handleRaiseDispute(
          editingExpense,
          data.note?.trim() || t('app.label.proposalDefaultNote'),
          proposal,
        );
        return;
      }
      if (
        !canEditExpense({
          expense: editingExpense,
          viewerMemberId,
          viewerIsKnown,
          tripOwnerMemberId: activeOwnerMemberId,
        })
      ) {
        showToast(t('app.error.expenseNotYoursEdit'), "error");
        return;
      }
      /*
        The stars, kept beside the ledger until the column exists.

        「先記著本機 我在日本沒帶電腦」. On the expense alone a rating would be
        wiped by the next cloud read — the server's row wins and has none —
        so it is recorded where a read cannot reach it. See `statedRatings`.
      */
      setStatedRatings((current) => setStatedRating(current, editingExpense.id, data.rating));
      setExpenses((prev) =>
        prev.map((e) =>
          e.id === editingExpense.id
            ? // Editing never reassigns ownership: the original creator stays
              // the creator even though the form does not carry the field.
              { ...data, id: e.id, createdByMemberId: e.createdByMemberId }
            : e,
        ),
      );
    } else {
      const expense: Expense = {
        ...data,
        id: generateId(),
        // The viewer creating the record owns it. In single-user mode the
        // viewer is the trip owner, so this is the canonical owner member id
        // rather than the legacy "me" alias.
        //
        // Only when the viewer was actually identified. `resolveViewer` answers
        // with the trip owner when it cannot match the signed-in account to
        // anyone on the roster, and that guess was being written onto other
        // people's money: the eSIM the second traveller bought and recorded on
        // her own phone is stored as the owner's, which is who the ledger would
        // have said to repay. An unattributed expense is a gap someone can fix;
        // a confidently wrong one is not, because nobody goes looking.
        createdByMemberId:
          data.createdByMemberId
          || (viewerResolution.isResolved ? viewerMemberId : undefined),
        linkedShoppingItemId: linkedItemId, // Link expense to shopping item
      };
      // Kept beside the ledger too; see the editing branch above.
      setStatedRatings((current) => setStatedRating(current, expense.id, expense.rating));
      setExpenses((prev) => [...prev, expense]);

      if (linkedItemId) {
        setShoppingList((prev) =>
          prev.map((item) =>
            item.id === linkedItemId ? { ...item, isPurchased: true } : item,
          ),
        );
      }

      // Custom toast for auto-creation
      if (data.needsReview) {
        showToast(t('app.toast.expenseAddedNeedsReview'), "error");
      } else if (!editingExpense) {
        // Standard create
        showToast(t('app.toast.expenseAdded'));
      }
    }
  };

  const handleOpenRefundSettlement = (estimatedRefund?: number) => {
    setRefundSettlementEstimate(estimatedRefund);
    setIsRefundSettlementOpen(true);
  };
  const settlementTripId = activeDraftId || currentLoadedTripId || "active";
  // Canonical owner TripMember id for the active trip. Every expense this
  // app creates uses it, so no new legacy "me" identity is ever minted.
  // Named apart from the imported ownerMemberIdForTrip() migration helper:
  // an identically named local would shadow it for the whole component body.
  const activeOwnerMemberId = `${settlementTripId}:owner`;
  /**
   * Whose trip this is, which is not 「whoever is holding the phone」.
   *
   * The roster was built with the local account in the owner seat on every
   * device, so the second traveller resolved as the owner of his 釜山: her
   * settlement had nobody to owe, and his bills offered her an edit button,
   * because every permission question answered 「you are the owner」.
   */
  const settlementOwnerUserId = ownerUserIdFor({
    storedOwnerId: drafts.find(draft => draft.id === settlementTripId)?.ownerId,
    viewerUserId: userId,
    companions,
  });
  /**
   * What to call the owner on a device that is not theirs.
   *
   * The local profile answers 「who am I」, never 「whose trip is this」, so using
   * it for the owner seat put the reader's own nickname on the row naming the
   * person they owe.
   */
  const viewerIsTripOwner = !settlementOwnerUserId || settlementOwnerUserId === userId;
  const ownerDisplayName = viewerIsTripOwner
    ? (authProfile?.displayName || userProfile.name || t('app.label.me'))
    : (remoteOwnerName || t('app.label.tripOwner'));
  const settlementMembers = buildTripMembers(
    settlementTripId,
    settlementOwnerUserId,
    ownerDisplayName,
    companions,
    friends,
  );

  /*
    The roster, for saying whose a personal itinerary item is.

    Built from the same `buildTripMembers` every other screen uses, so a
    companion's item is labelled with the name the split screen and the ledger
    already show them under.
  */
  const itineraryRoster = useMemo(
    () => buildTripMembers(
      activeDraftId || currentLoadedTripId || "active",
      settlementOwnerUserId,
      ownerDisplayName,
      companions,
      friends,
    ),
    [activeDraftId, currentLoadedTripId, settlementOwnerUserId, ownerDisplayName, companions, friends],
  );
  // Who is actually looking at this trip. Previously hard-wired to the owner,
  // which made every ownership check trivially true. It now resolves against
  // the roster and only falls back to the owner when the account has no seat
  // here (signed out, anonymous, or not yet linked) — which is exactly the
  // current single-user situation, so behavior is unchanged until a real
  // second member exists.
  const viewerResolution = resolveViewer({
    roster: settlementMembers,
    authUserId: authUser?.id,
    tripOwnerMemberId: activeOwnerMemberId,
  });
  // Dev-only override so shared-trip permissions can be reviewed by hand
  // without a second account. It only changes who the UI believes is looking;
  // every permission check still runs against the selected member.
  const viewerMemberId =
    (import.meta.env.DEV && devViewerOverride) || viewerResolution.memberId;

  /*
    Why this device cannot name the traveller holding it, when it cannot.

    Null on a solo trip and null whenever the viewer is resolved, so the
    banner is absent for everybody the app can actually identify. See
    `viewerIdentityNotice`.
  */
  /*
    Whether `viewerMemberId` is known rather than guessed.

    「你想辦法修好就對了」. The owner fallback does not merely fail to identify
    the second traveller — it asserts she is the owner, so every ownership
    question returns a confident wrong answer on her device. Passing this into
    the permission layer makes 「I could not identify you」 mean 「you own
    nothing here」 everywhere at once, instead of each caller remembering.

    True on a solo trip even when unresolved: with nobody else on the roster
    the fallback is simply correct, and every expense really is theirs.
  */
  const viewerIsKnown = viewerResolution.isResolved
    || !settlementMembers.some(member => member.type !== 'owner');

  const identityNotice = viewerIdentityNotice({
    roster: settlementMembers,
    authUserId: authUser?.id,
    tripOwnerMemberId: activeOwnerMemberId,
  });
  /**
   * Who an expense belongs to when nobody has said otherwise.
   *
   * It used to be the trip owner, flatly — so every bill the second traveller
   * recorded on her own phone was filed as his. 「哈哈❤️ 這筆帳是 gina 新增的
   * 看來被判斷成我新增的帳」: 888 of her own money sitting in his ledger, and
   * no screen anywhere disagreed.
   *
   * The person holding the phone is the one spending, whenever the app knows
   * who that is. The owner stays the fallback only while the viewer is
   * unresolved, which is the signed-out and single-user case.
   */
  const defaultPayerMemberId = viewerResolution.isResolved
    ? viewerMemberId
    : activeOwnerMemberId;

  /*
    What is waiting on whoever is holding this phone.

    Both directions: a question on a record I created, which is work I owe
    somebody, and an answer to a question I asked, which I would otherwise
    never go back and look for.
  */
  const disputeNotices = useMemo(
    () => unseenNotices(
      [
        ...disputeNoticesFor({
          expenses,
          viewerMemberId,
          tripOwnerMemberId: activeOwnerMemberId,
          members: settlementMembers,
        }),
        /*
          Invitations waiting on the person who received them.

          「當我發送好友邀請通知 Gina 要收到通知」. The sender's screen says 「已邀請」
          and the other person was told nothing — so the request sat waiting
          for somebody with no way to know it existed. The rows were already
          on her device; only the bell never saw them.
        */
        ...friendRequestNotices({
          friendships,
          people: friendPeople,
          myUserId: authUser?.id,
        }),
      ],
      seenDisputeNotices,
    ),
    [
      expenses, viewerMemberId, activeOwnerMemberId, settlementMembers, seenDisputeNotices,
      friendships, friendPeople, authUser?.id,
    ],
  );
  const openDisputeNotice = useCallback((notice: DisputeNotice) => {
    dismissDisputeNotice(notice.id);

    /*
      A friend request has no expense to open.

      Opening nothing is how a notice becomes a thing people stop tapping, so
      this goes where the request can actually be answered — the friends panel
      on the account screen, which already draws incoming invitations.
    */
    if (notice.kind === 'friend_request') {
      setAppSection('profile');
      setAccountView('account');
      return;
    }

    if (notice.expenseId) setDisputeExpenseId(notice.expenseId);
  }, [dismissDisputeNotice]);
  // Settlement is consumed per Expense x Member. An expense leaves the
  // outstanding set only when every non-owner participant is settled, so
  // settling Gina can no longer take V's share with it. Legacy unmarked
  // batches keep whole-expense semantics.
  /*
    The settlement screen sees only what is actually split.

    「不應該可以看到他的帳」「只能看到有分帳的清單才對」 — it was handed the whole
    ledger, so the other traveller's own coffee sat in the picker beside the
    taxi we shared: hers to account for, and offered up to be ticked into a
    settlement it has no part in.
  */
  const settlementVisibleExpenses = useMemo(
    () => settlementExpensesFor(expenses, viewerMemberId),
    [expenses, viewerMemberId],
  );
  /*
    Still owed, out of the bills this reader can see — one list, not two.

    This was filtered from the whole ledger while 成員結算明細 was handed
    `settlementVisibleExpenses`, so the settlement screen asked 「who owes
    whom」 twice, about two different sets of bills, and showed both answers
    at once. 「結算摘要顯示應付 NT$968，成員明細卻顯示 Ann 應付 NT$880、
    Sherry 應收 NT$904」. A settled bill had left the summary and was still
    counted in the member table, which can put the two surfaces in opposite
    directions, not merely a few dollars apart.

    Derived from the visible set rather than beside it, so outstanding is a
    strict subset of what the reader is shown and the scoping rule
    （「不應該可以看到他的帳」）cannot be lost on this path.
  */
  const outstandingExpenses = useMemo(
    () => filterOutstandingExpenses(
      settlementVisibleExpenses,
      settlementMembers,
      settlementBatches,
    ),
    [settlementVisibleExpenses, settlementMembers, settlementBatches],
  );
  // Shared storage for the open trip. Off entirely when Supabase is not
  // configured or nobody is signed in, so the offline local ledger is unchanged.
  /*
    The ledger with its stars on, and the list sync actually publishes.

    「星等放在這」 put them in a device-local store because the column did not
    exist. It does now, and `withStatedRatings` defers to any value already on
    the bill — so handing this list to sync uploads what this phone has been
    holding, once, and then quietly stops being the source. See
    `statedRatings`.
  */
  const ratedExpenses = useMemo(
    () => withStatedRatings(expenses, statedRatings),
    [expenses, statedRatings],
  );

  /*
    The journals for whichever trip is open.

    Re-read when the trip or the account changes and at no other time: they
    are this device's author's own, so there is no second writer to race, and
    a failed read keeps what was already on screen rather than blanking it.
  */
  useEffect(() => {
    const tripId = activeDraftId || currentLoadedTripId;
    if (!tripId || !authUser?.id || !isSyncAvailable()) {
      setJournals({});
      return;
    }
    let cancelled = false;
    void fetchTripJournals(tripId).then((result) => {
      if (cancelled || result.status !== "ok") return;
      setJournals(result.data);
    });
    return () => { cancelled = true; };
  }, [activeDraftId, currentLoadedTripId, authUser?.id]);

  /*
    The private records that hang on places rather than on stops.

    Fetched once per sign-in rather than per trip, because a place journal
    belongs to no journey — 「這家店是分帳」 is about a restaurant, not about
    which week somebody was in Tokyo.
  */
  useEffect(() => {
    if (!authUser?.id) { setPlaceJournals({}); return; }
    let cancelled = false;
    void fetchPlaceJournals().then((result) => {
      if (cancelled || result.status !== "ok") return;
      setPlaceJournals(result.data);
    });
    return () => { cancelled = true; };
  }, [authUser?.id]);

  /**
   * Writes one, and keeps the screen honest while the network answers.
   *
   * Written through the same `saveJournal` the itinerary uses — emptying it
   * of both words and pictures deletes the row, which is what 「清除紀錄」
   * says it does.
   */
  const handleSaveMyPlaceRecord = (
    placeKey: string,
    next: { text: string; photos: string[] },
  ) => {
    if (!authUser?.id || !placeKey.trim()) return;
    const key = placeJournalKey(placeKey);
    setPlaceJournals((current) => {
      const kept = { ...current };
      if (!next.text.trim() && next.photos.length === 0) delete kept[key];
      else kept[key] = { text: next.text, photos: next.photos };
      return kept;
    });
    void saveJournal({
      tripId: PLACE_JOURNAL_TRIP_ID,
      itemId: key,
      authorId: authUser.id,
      text: next.text,
      photos: next.photos,
    });
  };

  const tripSyncState = useTripSync({
    // The same trip id the rest of the screen uses. A trip opened from history
    // has no draft id, and keying sync on the draft alone left those trips
    // silently local.
    tripId: activeDraftId || currentLoadedTripId,
    authUserId: authUser?.id,
    tripName: draftName,
    viewerMemberId,
    destination: tripDestination || undefined,
    startDate: tripStartDate,
    endDate: tripEndDate,
    currency: tripCurrency || undefined,
    members: settlementMembers,
    expenses: ratedExpenses,
    itinerary,
    flightAnchors,
    // The want-to-go list, now shared: 「跟朋友會先把想去的地方列一個表單」. Only
    // the places that belong to this trip's destination travel with it — the
    // store is one list across every trip the traveller has ever planned.
    inspirations: tripScopedInspirations,
    /*
      購物清單, shared with the trip since 0031. 「幫我帶一條」 is why two people
      keep one list, and until now it lived on whichever phone typed it.
    */
    shoppingList,
    // 「Gina的介面無法看到退稅資訊」 — the destination's refund rule travels with
    // the trip now. Only the tax part: entry rules depend on whose passport
    // it is, and that is one traveller's business.
    taxRule: toSharedTaxRule(travelRules),
    note: cloudTripNote,
    /*
      What the owner calls this trip.

      Only reached on a trip somebody else owns — `identityPlan` will not hand
      this device a name it is allowed to publish. 「我把東京加他了」 and his
      rename stayed on his phone, because the trip row was inserted once and
      never updated; this is the other half of closing that.
    */
    onRemoteIdentity: (identity) => {
      setDraftName(identity.name);
      if (identity.destination) setTripDestination(identity.destination);
      if (identity.startDate) setTripStartDate(identity.startDate);
      if (identity.endDate) setTripEndDate(identity.endDate);
    },
    onRemoteSnapshot: (snapshot) => {
      // The remote copy wins on open. Someone else may have added an expense
      // since this device last looked, and the local copy has no way to know.
      isHydratingTripRef.current = false;
      /*
        Filed by date on the way in, like every other way a bill arrives.

        「這些歸帳」「要按照日期」 — the local re-file was being undone a moment
        after it ran: a shared trip hydrates from the cloud on every open, and
        the rows carry the stage that was guessed from the category before the
        date rule existed. 10/03 in 釜山 went back under 回國機場消費 each time,
        whatever this device had just worked out.

        The other phone's rows get the same treatment, so the two devices agree
        rather than taking turns overwriting each other.
      */
      setExpenses(
        refileExpensePhasesByDate(snapshot.expenses, {
          startDate: tripStartDate,
          endDate: tripEndDate,
        }),
      );
      // Same rule as the ledger: whoever else is on this trip may have moved
      // a day since this device last looked, and the local copy cannot tell.
      setItinerary(snapshot.itinerary);
      /*
        購物清單, by the same rule as the ledger and the itinerary.

        `undefined` means 0031 has not reached this database and the table
        said nothing — which must never be read as 「the list is empty」, or
        one device without the migration would wipe the other's list.
      */
      if (snapshot.shoppingList) setShoppingList(snapshot.shoppingList);
      // Flights arrive with the rest of the trip now. Every remote anchor id
      // is registered as known before the list is applied, so the
      // reconciliation treats them as this device's own from here on — without
      // that, the next edit would see them as strangers and refuse to clean up
      // the items they derive.
      if (snapshot.flightAnchors.length) {
        isHydratingTripRef.current = false;
        for (const anchor of snapshot.flightAnchors) {
          knownFlightAnchorIds.current.add(anchor.id);
        }
        setFlightAnchors(snapshot.flightAnchors);
        setFlightMode(flightModeFromAnchors(snapshot.flightAnchors));
      }
      /*
        The shared want-to-go list, folded into the local one.

        Merged rather than replaced: this store holds every trip the traveller
        has ever saved a place for, and the snapshot only knows about this one.
        Duplicates fold together on the way in — 「也要可以檢查是否重複」 — so the
        same restaurant saved by both phones is one entry carrying both sets of
        notes, not two sitting on top of each other.

        `undefined` means the server has not got the table yet and has said
        nothing, which is not the same as saying the list is empty.
      */
      if (snapshot.inspirations) {
        /*
          Applied, not merged — scoped to this trip.

          「這也刪掉過了又出現」. Merging has no way to say 「this one is gone」: a
          place removed on the other phone was still here, so it looked like
          something the server had not heard about and went straight back up.
          Everything else on the trip has always been replaced by the server's
          copy; this list is the same, except that the store spans every trip,
          so only the places belonging to this one are replaced.
        */
        setSavedTravelInspirations((current) =>
          applyTripInspirations(
            current,
            /*
              Minus what this device deleted. The replacement below is what
              hands a deleted place back — it is the server's copy, and the
              server has not been told yet. Filtering here is also what lets
              the next push prune the row: the prune deletes what this device
              was holding and no longer holds.
            */
            withoutDeletedSavedPlaces(snapshot.inspirations ?? []),
            (inspiration) => matchesTripDestination(inspiration, tripInspirationContext).matched,
          ));
      }

      /*
        The shared tax rule, for the traveller who never ran the research.

        Local research wins where there is any: it was run for this device and
        cannot be older than what a companion uploaded. This only fills the
        empty case, which is the one she was looking at.
      */
      if (snapshot.taxRule) {
        setTravelRules((current) =>
          mergeSharedTaxRule(current, snapshot.taxRule, tripDestination));
      }
      // The owner is derived locally from the account, not stored as a
      // companion, so only the others come back into the companion list.
      //
      // Carrying the account and the kind of seat, not just the name. Dropping
      // them is what left the owner's phone calling a joined traveller 「訪客」,
      // what made every device answer "the owner" when asked who was using it,
      // and what sent an unlinked roster back to the server on the next push —
      // removing her from the trip minutes after each invite she accepted.
      const remoteCompanions = snapshot.members
        .filter((member) => member.type !== "owner")
        .map((member) => ({
          id: member.id,
          name: member.name,
          ...(member.userId ? { userId: member.userId } : {}),
          ...(member.type === "member" || member.type === "guest" ? { type: member.type } : {}),
        }));
      if (remoteCompanions.length) setCompanions(remoteCompanions);
      /*
        The owner's name, which only the server knows.

        The owner seat was discarded on read and then relabelled from whatever
        profile this device was signed in as, so the second traveller's
        settlement read 「應付給 諮 NT$ 16,000」 — her own nickname on the row
        naming who she owes. The amount and the direction were finally right and
        the person was still wrong.
      */
      const remoteOwner = snapshot.members.find((member) => member.type === "owner");
      if (remoteOwner?.name) setRemoteOwnerName(remoteOwner.name);
    },
  });

  useEffect(() => {
    // No UI for sync state yet — deliberately. It either works or the local
    // ledger carries on, and a badge that says "同步中" on every keystroke would
    // be noise. Visible in dev while the behaviour is being verified.
    if (!import.meta.env.DEV) return;
    console.info("[tripSync]", {
      state: tripSyncState,
      tripId: activeDraftId || currentLoadedTripId,
      // "off" has three quite different causes and they are indistinguishable
      // from the state alone, which is exactly when time gets wasted.
      supabaseConfigured,
      signedIn: Boolean(authUser?.id),
    });
  }, [activeDraftId, currentLoadedTripId, tripSyncState, authUser?.id]);

  const handleOpenSettlement = () => {
    setSettlementNavDebug((current) => ({
      ...current,
      clickCount: current.clickCount + 1,
      handlerEntered: true,
      stateBefore: isSettlementOpen ? "settlement" : "closed",
      lastNavigationError: "none",
    }));
    setIsSettlementOpen(true);
  };
  const handleSaveSettlementBatch = (batch: SettlementBatch) => {
    setSettlementBatches((current) => [
      ...current.filter((item) => item.id !== batch.id),
      batch,
    ]);
    showToast(t('app.toast.settlementCreated'));
  };
  const handleUpdateSettlementBatch = (
    batchId: string,
    frozenResult?: FrozenSettlementResult,
  ) => {
    setSettlementBatches((current) =>
      current.map((batch) =>
        batch.id === batchId
          ? {
              ...batch,
              status: "settled",
              settledAt: new Date().toISOString(),
              // Freeze the agreed result so a later calculator change cannot
              // rewrite settled history. An existing frozen result is never
              // overwritten; a missing one is simply left missing.
              frozenResult: batch.frozenResult ?? frozenResult,
            }
          : batch,
      ),
    );
    showToast(t('app.toast.markedSettled'));
  };
  const handleDeleteSettlementBatch = (batchId: string) => {
    setSettlementBatches((current) =>
      current.filter((batch) => batch.id !== batchId),
    );
    showToast(t('app.toast.settlementDeleted'));
  };

  const handleConfirmRefundSettlement = (
    amount: number,
    method: PaymentMethod,
  ) => {
    const currency =
      travelRules?.taxRefund?.numericRule?.currency ||
      taxRule?.currency ||
      tripCurrency;
    /*
      One refund per trip, found by what it is rather than where it sits.

      「我按下去確認入帳 沒有反應」. This asked whether a 退稅入帳 was in the 返程
      stage, and a refund is no longer guaranteed to be there — the stage comes
      from the date now, so one recorded mid-trip is filed 旅行中 and stopped
      being recognised. Matching on the record itself cannot drift that way.
    */
    const existing = findDuplicateRefund(expenses);
    if (existing) {
      // Said where it can be acted on, and the dialogue stays open: closing it
      // with only a toast behind it is what read as the button doing nothing.
      showToast(
        t('app.error.refundAlreadyRecorded', { date: existing.date, amount: Math.abs(existing.amount).toLocaleString(), currency: existing.currency }),
        "error",
      );
      return;
    }
    const existingRate = expenses.find(
      (expense) =>
        expense.currency.toUpperCase() === currency.toUpperCase() &&
        Number.isFinite(expense.exchangeRate) &&
        expense.exchangeRate > 0,
    )?.exchangeRate;
    const rate =
      existingRate ||
      COMMON_CURRENCIES.find((item) => item.code === currency)?.defaultRate ||
      1;
    // The day the refund was collected, read in the traveller's own timezone.
    // toISOString() is UTC, which in Seoul turns the evening into tomorrow.
    const refundedOn = localToday();
    handleSaveExpense({
      date: refundedOn,
      description: REFUND_DESCRIPTION,
      amount: -amount,
      currency,
      exchangeRate: rate,
      twdAmount: -(amount * rate),
      category: Category.OTHER,
      paymentMethod: method,
      // The stage follows the date, like every other bill. A refund collected
      // at the airport on the way home is 返程; one handed back at the till
      // mid-trip belongs to the days it was spent in.
      phase: phaseForExpenseDate(refundedOn, {
        startDate: tripStartDate,
        endDate: tripEndDate,
      }, Category.OTHER),
      payerId: defaultPayerMemberId,
      beneficiaries: [defaultPayerMemberId],
      splitMethod: "EQUAL",
      splitAllocations: {},
      handlingFee: 0,
    });
    setIsRefundSettlementOpen(false);
  };

  const handleDeleteExpense = (id: string) => {
    // Permission is enforced here, at the action boundary. Hiding the button is
    // presentation only; this handler stays reachable from stale renders and
    // future callers, so an unauthorized id must never reach the state update.
    const request = resolveExpenseDeleteRequest({
      expenses,
      expenseId: id,
      viewerMemberId,
      viewerIsKnown,
      tripOwnerMemberId: activeOwnerMemberId,
    });

    if (request.status === "not-found") return;

    if (request.status === "denied") {
      showToast(t('app.error.expenseNotYoursDelete'), "error");
      return;
    }

    const { permission } = request;

    // Confirmation moved from window.confirm to an in-app modal. Nothing is
    // removed here; the pending record is parked and the actual deletion runs
    // unchanged in performDeleteExpense once the user presses 刪除.
    setPendingExpenseDeletion({
      expense: request.expense,
      adminCreatorName: permission.requiresAdminConfirmation
        ? memberNameById(settlementMembers, permission.creatorMemberId)
        : undefined,
    });
  };

  const performDeleteExpense = (id: string) => {
    const targetExpense = expenses.find((e) => e.id === id);

    // If this expense was linked to a shopping item, revert that item to unpurchased
    if (targetExpense && targetExpense.linkedShoppingItemId) {
      setShoppingList((prev) =>
        prev.map((item) =>
          item.id === targetExpense.linkedShoppingItemId
            ? { ...item, isPurchased: false }
            : item,
        ),
      );
    }

    setExpenses((prev) => prev.filter((e) => e.id !== id));
    showToast(t('app.toast.expenseDeleted'), "error");
  };

  /**
   * Marks a purchase as already refunded at the till, or unmarks it.
   *
   * 「退稅有些店家是直接可以在購物結帳時扣除，所以要讓我每筆都點選已經扣除」. Korea
   * calls it 즉시환급. Those purchases leave the airport estimate, because
   * counting them again inflates a figure somebody is about to queue for.
   *
   * Only the person who recorded it may mark it: whether the shop refunded at
   * the counter is a fact about their receipt, and the other traveller was not
   * holding it.
   */
  const handleToggleRefundedAtPurchase = (expenseId: string, refunded: boolean) => {
    const target = expenses.find((entry) => entry.id === expenseId);
    if (!target) return;
    if (
      viewerMemberId &&
      activeOwnerMemberId &&
      !canEditExpense({
        expense: target,
        viewerMemberId,
        viewerIsKnown,
        tripOwnerMemberId: activeOwnerMemberId,
      })
    ) {
      showToast(t('app.error.expenseNotYoursFlag'), "error");
      return;
    }
    setExpenses((prev) =>
      prev.map((entry) =>
        entry.id === expenseId
          ? { ...entry, taxRefundedAtPurchase: refunded ? true : undefined }
          : entry,
      ),
    );
    showToast(refunded ? t('app.toast.refundedAtTill') : t('app.toast.refundFlagCleared'));
  };

  /**
   * Marks a purchase as outside the refund scheme.
   *
   * 「要加一個按鈕：不可退稅」. The rule knows a threshold and a rate and nothing
   * about what the shop is, so a meal, a service or a store that is not
   * tax-free registered all get counted in — and the headline then promises
   * money nobody can collect.
   *
   * Same permission as the mark beside it: it is a statement about the
   * recorder's own receipt.
   */
  const handleToggleRefundIneligible = (expenseId: string, ineligible: boolean) => {
    const target = expenses.find((entry) => entry.id === expenseId);
    if (!target) return;
    if (
      viewerMemberId &&
      activeOwnerMemberId &&
      !canEditExpense({
        expense: target,
        viewerMemberId,
        viewerIsKnown,
        tripOwnerMemberId: activeOwnerMemberId,
      })
    ) {
      showToast(t('app.error.expenseNotYoursFlag'), "error");
      return;
    }
    setExpenses((prev) =>
      prev.map((entry) =>
        entry.id === expenseId
          ? { ...entry, taxRefundIneligible: ineligible ? true : undefined }
          : entry,
      ),
    );
    showToast(ineligible ? t('app.toast.markedIneligible') : t('app.toast.refundFlagCleared'));
  };

  /**
   * Records what a refund actually came to.
   *
   * 「如果按下去 可以輸入正確退稅金額 你之後就能反推退稅的規則？」 — the figure
   * replaces the estimate for that purchase, and feeds the rate used to estimate
   * purchases of a similar size. Same permission as the mark beside it: it is a
   * fact about the recorder's own receipt.
   */
  const handleRecordActualRefund = (expenseId: string, actual: number | undefined) => {
    const target = expenses.find((entry) => entry.id === expenseId);
    if (!target) return;
    if (
      viewerMemberId &&
      activeOwnerMemberId &&
      !canEditExpense({
        expense: target,
        viewerMemberId,
        viewerIsKnown,
        tripOwnerMemberId: activeOwnerMemberId,
      })
    ) {
      showToast(t('app.error.expenseNotYoursFill'), "error");
      return;
    }
    setExpenses((prev) =>
      prev.map((entry) =>
        entry.id === expenseId
          ? {
              ...entry,
              taxRefundActual: actual,
              taxRefundChannel: actual === undefined
                ? undefined
                : entry.taxRefundedAtPurchase ? "at_till" : "airport",
            }
          : entry,
      ),
    );
    showToast(actual === undefined ? t('app.toast.actualRefundCleared') : t('app.toast.actualRefundRecorded'));
  };

  // Disputes never change money. Each handler runs the pure rule first and only
  // writes back the expense the service returns, so an unauthorized call — from
  // a stale render or any future caller — cannot attach or close anything.
  const applyDisputeOutcome = (
    outcome: ReturnType<typeof raiseDispute>,
    successToast: string,
  ) => {
    if (outcome.status !== "ok") {
      showToast(t('app.error.actionFailedRefresh'), "error");
      return;
    }
    const updated = outcome.expense;
    setExpenses((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
    setDisputeExpenseId(updated.id);
    showToast(successToast);
  };

  const disputeContextFor = (expense: Expense) => ({
    expense,
    viewerMemberId,
    viewerIsKnown,
    tripOwnerMemberId: activeOwnerMemberId,
  });

  const handleRaiseDispute = (
    expense: Expense,
    message: string,
    proposal?: ExpenseProposal,
  ) => {
    applyDisputeOutcome(
      raiseDispute(disputeContextFor(expense), {
        message,
        id: generateId(),
        proposal,
      }),
      proposal ? t('app.toast.proposalSent') : t('app.toast.disputeRaised'),
    );
  };

  // Approving writes the proposed number onto the expense and closes the
  // question in one step; the service refuses if the record moved on since.
  const handleApproveDisputeProposal = (
    expense: Expense,
    disputeId: string,
    response: string,
  ) => {
    applyDisputeOutcome(
      approveDisputeProposal(disputeContextFor(expense), { disputeId, response }),
      t('app.toast.proposalApproved'),
    );
  };

  const handleResolveDispute = (
    expense: Expense,
    disputeId: string,
    response: string,
  ) => {
    applyDisputeOutcome(
      resolveDispute(disputeContextFor(expense), { disputeId, response }),
      t('app.toast.markedAnswered'),
    );
  };

  const handleRevertDisputeProposal = (expense: Expense, disputeId: string) => {
    applyDisputeOutcome(
      revertDisputeProposal(disputeContextFor(expense), { disputeId }),
      t('app.toast.proposalWithdrawn'),
    );
  };

  const handleWithdrawDispute = (expense: Expense, disputeId: string) => {
    applyDisputeOutcome(
      withdrawDispute(disputeContextFor(expense), { disputeId }),
      t('app.toast.disputeWithdrawn'),
    );
  };

  const handleConfirmExpenseDeletion = () => {
    const pending = pendingExpenseDeletion;
    // Close first, so a double press cannot fire the delete twice: the second
    // press finds no pending record and does nothing.
    setPendingExpenseDeletion(null);
    if (pending) performDeleteExpense(pending.expense.id);
  };

  const handleEditExpense = (expense: Expense) => {
    // A non-creator does not edit — they propose. Same form, different outcome,
    // so "this number is wrong" does not dead-end at a refusal toast.
    const mayEdit = canEditExpense({
      expense,
      viewerMemberId,
      viewerIsKnown,
      tripOwnerMemberId: activeOwnerMemberId,
    });
    if (!mayEdit) {
      const mayPropose = canRaiseDispute({
        expense,
        viewerMemberId,
        viewerIsKnown,
        tripOwnerMemberId: activeOwnerMemberId,
      }).allowed;
      if (!mayPropose) {
        showToast(t('app.error.expenseViewOnly'), "error");
        return;
      }
      setIsProposalMode(true);
    } else {
      setIsProposalMode(false);
    }
    // Editing is a different context from settling: leaving the settlement
    // sheet open behind the form buries it and makes "back" ambiguous.
    setIsSettlementOpen(false);
    setExpenseFormPhase(expense.phase);
    setEditingExpense(expense);
    setIsFormOpen(true);
  };

  const handleArchiveTrip = (name: string, totalCost: number) => {
    try {
      // Use explicit trip dates if available, otherwise calculate from expenses
      let start = tripStartDate;
      let end = tripEndDate;

      if (!start || !end) {
        const range = getExpenseDateRange(expenses);
        start = range.start;
        end = range.end;
      }

      const archivedTripId =
        activeDraftId || currentLoadedTripId || generateId();
      const sourceDraft = drafts.find((draft) => draft.id === archivedTripId);
      const archivedAt = new Date().toISOString();
      const newTrip: Trip = buildArchivedTrip({
        id: archivedTripId,
        ownerId: userId,
        name,
        totalCost,
        startDate: start,
        endDate: end,
        archivedAt,
        destination: tripDestination,
        travelCountry,
        expenses,
        companions,
        shoppingList,
        itinerary,
        savedInspirations,
        flightAnchors,
        flightMode,
        settlementBatches,
        planBrief,
        carRentals,
        selectedPassportId,
        comparisonCountryCode,
        currency: tripCurrency,
        budget: tripBudget,
        travelBook,
        taxRule,
        visaInfo,
        travelRules,
        sourceDraft,
      });

      setTripHistory((prev) => [
        newTrip,
        ...prev.filter((trip) => trip.id !== archivedTripId),
      ]);
      setDrafts((prev) => prev.filter((draft) => draft.id !== archivedTripId));
      setExpenses([]);
      setCompanions([]);
      setShoppingList([]);
      setItinerary([]);
      setTravelBook(null);
      setIsTravelBookOpen(false);
      setCurrentLoadedTripId(null);
      setActiveDraftId(null);
      setDraftName(""); // Clear draft name
      setTripStartDate("");
      setTripEndDate("");
      setCurrentPhase("pre");
      setTripDestination("");
      setTravelCountry("");
      setTripScope(undefined);
      setTripTransport(undefined);
      setComparisonCountryCode("");
      setTaxRule(null);
      setVisaInfo(null);
      setTravelRules(undefined);

      showToast(t('app.toast.tripArchived'));
      setViewMode("bookshelf"); // Go back to shelf
    } catch (e) {
      console.error(e);
      showToast(t('app.error.archiveFailed'), "error");
    }
  };

  const handleOpenCompletedTrip = (trip: Trip) => {
    isHydratingTripRef.current = true;
    setForceDraftEmptyState(false);
    setActiveDraftId(null);
    // A finished trip opened from the shelf arrives the same way, and needs the
    // same rule. See the draft path above.
    setExpenses(
      refileExpensePhasesByDate(migrateExpenses(trip.expenses || [], trip.id), {
        startDate: trip.startDate,
        endDate: trip.endDate,
      }),
    );
    setCompanions(trip.companions || []);
    setShoppingList(trip.shoppingList || []);
    setItinerary(Array.isArray(trip.itinerary) ? trip.itinerary : []);
    const persistedTravelBook = readStoredTravelBook(trip) ?? null;
    setTravelBook(persistedTravelBook);
    setIsTravelBookOpen(Boolean(persistedTravelBook));
    setCurrentLoadedTripId(trip.id);
    setTripStartDate(trip.startDate);
    setTripEndDate(trip.endDate);
    setTripDestination(trip.destination || "");

    // Restore Tax Rule
    if (trip.taxRule) {
      setTaxRule(trip.taxRule);
      setTravelCountry(trip.travelCountry || trip.taxRule.country);
    } else {
      setTaxRule(null);
      setTravelCountry(trip.travelCountry || "");
    }
    setComparisonCountryCode(trip.comparisonCountryCode || "");
    setTripTransport(trip.tripTransport);
    /*
      Per-trip, like everything else here — see the draft path.

      「我選了國內旅遊 還是問我入境規定」: this line was missing, so a trip
      classified 國內 asked about a border every time it was opened, and a
      trip to Japan opened after a weekend in 台南 inherited 'domestic' and
      hid the entry rules entirely. Restored, never re-derived: the stored
      answer is the one the traveller gave.
    */
    setTripScope(trip.tripScope);

    // Restore Visa Info
    if (trip.visaInfo) {
      setVisaInfo(trip.visaInfo);
    } else {
      setVisaInfo(null);
    }

    setCurrentPhase("summary");
    setViewMode("trip");
    showToast(t('app.toast.recapOpened', { name: trip.name }));
  };

  const handleOpenDraft = (draftId: string) => {
    const draft = drafts.find((candidate) => candidate.id === draftId);
    if (!draft) return;
    hydrateDraft(draft);
    setViewMode("trip");
    showToast(t('app.toast.tripOpened', { name: draft.name || t('app.label.untitledTrip') }));
  };

  /**
   * Put a trip's own name back, from the cloud row that still has it.
   *
   * The live screen fields are set as well as the stored draft, and only when
   * that trip is the open one: the standing persistence effect writes the
   * screen into `activeDraftId`, so restoring the draft alone would be undone
   * on the next render by the very mechanism that caused this.
   */
  /**
   * 「取回」 — somebody asked for a deleted trip back, in as many words.
   *
   * Clearing the tombstone is the whole act: the sign-in merge already adds
   * every cloud trip this device lacks, and it was only this list standing in
   * the way. The shell draft goes in here too so the trip appears on the
   * shelf now rather than after a reload, and its contents arrive the moment
   * it is opened and synced — the same path every merged trip takes.
   */
  /*
    「我不要同步」 — the other answer to the notice.

    Device-local and non-destructive: the cloud row stays, so another phone, or
    this one after a re-invite, still finds the trip. 「Stop offering me this」
    is not 「destroy it」, and a shared trip belongs to everyone on it.
  */
  const handleDeclineRecovery = (trip: RecoverableTrip) => {
    rememberDeclinedRecovery(trip.id);
    setRecoverableTripList((current) => current.filter((entry) => entry.id !== trip.id));
  };

  const handleRecoverTrip = (trip: RecoverableTrip) => {
    forgetDeletedTrip(trip.id);
    // Asked for it back after all, so a future deletion can be offered again.
    forgetDeclinedRecovery(trip.id);
    const now = new Date().toISOString();
    setDrafts((current) =>
      current.some((draft) => draft.id === trip.id)
        ? current
        : [
            ...current,
            {
              id: trip.id,
              name: trip.name,
              destination: trip.destination,
              startDate: trip.startDate,
              endDate: trip.endDate,
              currency: trip.currency,
              // Never the account doing the recovering: see `fetchMyTrips`.
              ownerId: trip.ownerId,
              expenses: [],
              companions: [],
              shoppingList: [],
              createdAt: now,
              updatedAt: now,
            },
          ],
    );
    setRecoverableTripList((current) => current.filter((entry) => entry.id !== trip.id));
    showToast(t('app.toast.tripRestored', { name: trip.name || t('app.label.untitledTrip') }));
  };

  const handleRestoreTripIdentity = (drift: IdentityDrift) => {
    setDrafts((current) =>
      current.map((draft) =>
        draft.id === drift.id
          ? {
              ...draft,
              name: drift.cloudName,
              destination: drift.cloudDestination ?? draft.destination,
              startDate: drift.cloudStartDate ?? draft.startDate,
              endDate: drift.cloudEndDate ?? draft.endDate,
            }
          : draft,
      ),
    );
    if (activeDraftId === drift.id) {
      setDraftName(drift.cloudName);
      if (drift.cloudDestination) setTripDestination(drift.cloudDestination);
      if (drift.cloudStartDate) setTripStartDate(drift.cloudStartDate);
      if (drift.cloudEndDate) setTripEndDate(drift.cloudEndDate);
    }
    setIdentityDrifts((current) => current.filter((entry) => entry.id !== drift.id));
    showToast(t('app.toast.nameReverted', { name: drift.cloudName }));
  };

  const handleCreateNewTrip = () => {
    setPendingTripDestination(null);
    setTripSetupMode("create");
    setViewMode("tripSetup");
  };

  /**
   * Opens the existing Create Trip flow with a saved destination prefilled. It
   * persists nothing: the user still confirms dates and settings, and the trip is
   * created only by the normal handleSubmitTripSetup path.
   */
  const handleCreateTripFromSavedDestination = (
    country: string,
    city: string,
  ) => {
    setPendingTripDestination({ country, city });
    setTripSetupMode("create");
    // The saved-destination detail screen renders ahead of the setup screen, so it
    // has to step aside for the Create Trip flow to become reachable.
    setSelectedSavedDestination(null);
    setAppSection("trips");
    setViewMode("tripSetup");
  };

  const openCommunityComposer = () => {
    setIsGlobalActionOpen(false);
    if (authStatus !== "authenticated") {
      setReturnToCommunityComposer(true);
      setAuthEntryContext("community");
      setAccountView("landing");
      setAppSection("profile");
      return;
    }
    setCommunityView("create");
    setAppSection("community");
    setViewMode("community");
  };
  const openSourceCommunityPost = (postId?: string) => {
    if (!postId || !communityPosts.some((post) => post.id === postId)) {
      showToast(t('app.error.originalPostMissing'), "error");
      return;
    }
    setSelectedCommunityPostId(postId);
    setSelectedSavedDestination(null);
    setCommunityView("detail");
    setAppSection("community");
    setViewMode("community");
  };
  /**
   * Send a post up when it belongs to this account.
   *
   * Posts written before signing in carry the device id as their author; the
   * row's creator references a real account, so pushing those would fail on
   * every save. They stay local until the ownership migration re-homes them.
   */
  const syncPostUp = (post: CommunityPost) => {
    if (!isSyncAvailable() || !isPushablePost(post, authUser?.id)) return;
    void pushCommunityPost(post).then((result) => {
      if (result.status === "error" && import.meta.env.DEV) {
        console.warn("[communitySync] push failed", result.message);
      }
    });
  };

  const saveCommunityPost = (post: CommunityPost) => {
    setCommunityPosts((current) => [
      post,
      ...current.filter((item) => item.id !== post.id),
    ]);
    syncPostUp(post);
    setCommunityView("home");
    showToast(t('app.toast.draftSaved'));
  };
  const publishCommunityPost = (post: CommunityPost) => {
    setCommunityPosts((current) => [
      post,
      ...current.filter((item) => item.id !== post.id),
    ]);
    syncPostUp(post);
    setCommunityView("home");
    showToast(t('app.toast.postPublished'));
  };
  const saveCommunitySlices = async (slices: PostSlice[]) => {
    setSavePipelineDebug((current) => ({
      ...current,
      confirmClicked: true,
      selectedSliceCount: slices.length,
      selectedSliceIds: slices.map((slice) => slice.id),
      handlerEntered: true,
      error: "",
    }));
    if (!selectedCommunityPostId) {
      setSavePipelineDebug((current) => ({
        ...current,
        error: "selectedCommunityPostId missing",
      }));
      return null;
    }
    // Resolve ownership at the moment of confirmation. This keeps anonymous saves
    // local after logout even if a handler was rendered before the auth transition.
    const persistedAnonymousUserId =
      localStorage.getItem("trippie_user_id") || anonymousUserId;
    const saveUserId = authUser?.id || persistedAnonymousUserId;
    const now = new Date().toISOString();
    const target = communityPosts.find(
      (post) => post.id === selectedCommunityPostId,
    );
    if (!target) {
      setSavePipelineDebug((current) => ({
        ...current,
        error: "target post missing",
      }));
      return null;
    }
    setSavePipelineDebug((current) => ({
      ...current,
      stateCountBefore: savedTravelInspirations.length,
    }));
    const resolvedSlices = await Promise.all(
      slices.map(async (slice) => {
        if (slice.placeId) return { slice, resolved: null };
        const resolved = await resolvePlace(
          `${slice.placeName || slice.title} ${slice.city} ${slice.country}`,
          slice.country,
        ).catch(() => null);
        return { slice, resolved };
      }),
    );
    const placePhotos = await Promise.all(
      resolvedSlices.map(async ({ slice, resolved }) => {
        const placeId = slice.placeId || resolved?.placeId;
        return placeId ? fetchPlacePhoto(placeId).catch(() => null) : null;
      }),
    );

    setSavedTravelInspirations((current) => {
      const next = [...current];
      // Captured here, before the nested setSavePipelineDebug callback below
      // shadows `current` with the debug object. It read `current.length` on
      // that object, so the panel's setterPrev row was always undefined — a
      // diagnostic that reported nothing while looking like a measurement.
      const countBeforeThisSave = current.length;
      let dedupeMatchCount = 0;
      resolvedSlices.forEach(({ slice, resolved }, index) => {
        const existingIndex = next.findIndex(
          (item) =>
            item.savedByUserId === saveUserId &&
            item.sourceSliceId === slice.id,
        );
        const savedNotes = slice.notes.map((note) => ({
          id: generateId(),
          sourceNoteId: note.id,
          sourceSliceId: slice.id,
          sourcePostId: target.id,
          sourceCreatorId: target.creatorId,
          type: note.type,
          text: note.text,
        }));
        const placeId = slice.placeId || resolved?.placeId;
        const placePhotoUrl = placePhotos[index]?.imageUrl;
        const placeMetadata = {
          placeId,
          resolvedPlaceName: resolved
            ? slice.placeName || slice.title
            : undefined,
          formattedAddress: resolved?.address,
          latitude: resolved?.latitude,
          longitude: resolved?.longitude,
          placePhotoUrl,
        };
        if (existingIndex >= 0) {
          dedupeMatchCount += 1;
          const existing = next[existingIndex];
          const notes = [...existing.notes];
          savedNotes.forEach((note) => {
            if (!notes.some((item) => item.sourceNoteId === note.sourceNoteId))
              notes.push(note);
          });
          next[existingIndex] = {
            ...existing,
            ...placeMetadata,
            notes,
            sourceNoteIds: Array.from(
              new Set(notes.map((note) => note.sourceNoteId)),
            ),
          };
        } else {
          next.push({
            id: generateId(),
            savedByUserId: saveUserId,
            country: slice.country,
            city: slice.city,
            placeName: slice.placeName || slice.title,
            ...placeMetadata,
            sourcePostId: target.id,
            sourceSliceId: slice.id,
            sourceCreatorId: target.creatorId,
            sourceNoteIds: Array.from(
              new Set(savedNotes.map((note) => note.sourceNoteId)),
            ),
            savedAt: now,
            notes: savedNotes,
          });
        }
      });
      const savedByUserIdInput = saveUserId;
      const savedObjectSavedByUserId =
        next.find(
          (item) =>
            item.savedByUserId === savedByUserIdInput &&
            item.sourcePostId === target.id,
        )?.savedByUserId || "";
      setOwnershipSaveDebug({
        currentUserIdAtSave: saveUserId,
        savedByUserIdInput,
        savedObjectSavedByUserId,
        storageSavedByUserId: savedObjectSavedByUserId,
      });
      setSavePipelineDebug((current) => ({
        ...current,
        saveObjectsCreated: resolvedSlices.length,
        filteredOutCount: 0,
        dedupeMatchCount,
        stateCountInsideSetterPrev: countBeforeThisSave,
        stateCountInsideSetterNext: next.length,
      }));
      return next;
    });
    showToast(t('app.toast.inspirationsSaved', { count: slices.length }));
    return {
      selectedPostId: selectedCommunityPostId,
      canonicalPostFound: true,
      saveInputSliceCount: slices.length,
      generatedCanonicalSliceIds: slices.map((slice) => slice.id).slice(0, 3),
      generatedCanonicalNoteCount: slices.reduce(
        (count, slice) => count + slice.notes.length,
        0,
      ),
      postIdPreserved: slices.every(
        (slice) =>
          slice.postId === target.id &&
          slice.notes.every((note) => note.postId === target.id),
      ),
      creatorIdPreserved: slices.every(
        (slice) =>
          slice.creatorId === target.creatorId &&
          slice.notes.every((note) => note.creatorId === target.creatorId),
      ),
      communityPostsUpdated: false,
      canonicalSlicesAfterSave: 0,
      savedByUserId: saveUserId,
    };
  };
  const resetCommunityPersonalSaves = (postId: string) => {
    setSavedTravelInspirations((current) =>
      current.filter(
        (item) =>
          !(item.savedByUserId === userId && item.sourcePostId === postId),
      ),
    );
    showToast(t('app.toast.postSavesResetDev'));
  };
  const removeSavedTravelInspiration = (itemId: string) => {
    /*
      「我剛剛刪除了首爾的收藏 又跑回來了」 — deleted here, on the shelf, where no
      trip is open to carry the deletion to the server. The refusal is recorded
      so the sync of the trip that owns the place honours it later.
    */
    rememberDeletedSavedPlaces(
      savedTravelInspirations.filter((item) => item.id === itemId));
    setSavedTravelInspirations((current) =>
      current.filter((item) => item.id !== itemId),
    );
    showToast(t('app.toast.inspirationRemoved'));
  };
  const resolveSavedTravelInspiration = async (
    item: SavedTravelInspiration,
  ) => {
    if (item.placeId) return;
    const resolved = await resolvePlace(
      `${item.placeName} ${item.city} ${item.country}`,
      item.country,
    ).catch(() => null);
    if (!resolved?.placeId) return;
    const photo = await fetchPlacePhoto(resolved.placeId).catch(() => null);
    setSavedTravelInspirations((current) =>
      current.map((currentItem) =>
        currentItem.id === item.id
          ? {
              ...currentItem,
              placeId: resolved.placeId,
              resolvedPlaceName: item.placeName,
              formattedAddress: resolved.address,
              latitude: resolved.latitude,
              longitude: resolved.longitude,
              placePhotoUrl: photo?.imageUrl,
            }
          : currentItem,
      ),
    );
  };

  const handleEditTrip = () => {
    setTripSetupMode("edit");
    setViewMode("tripSetup");
  };

  const handleSubmitTripSetup = async ({
    destination,
    startDate,
    endDate,
    currency,
    budget,
    companions: nextCompanions,
    tripScope: nextTripScope,
    tripTransport: nextTripTransport,
  }: TripSetupValues, brief?: TripPlanBrief) => {
    // A trip started from a saved destination already knows its country, which
    // gives the place lookup the context it would otherwise have to guess.
    const countryContext =
      (tripSetupMode === "create" ? pendingTripDestination?.country : "") ||
      travelCountry;
    const resolved = await resolvePlace(destination, countryContext).catch(
      () => null,
    );
    const metadata = resolved
      ? {
          destinationCountry: resolved.country || countryContext || undefined,
          destinationAddress: resolved.address,
          destinationLatitude: resolved.latitude,
          destinationLongitude: resolved.longitude,
          destinationPlaceId: resolved.placeId,
        }
      : {};
    if (tripSetupMode === "create") {
      const now = new Date().toISOString();
      const newDraftId = generateId();
      const newDraft: TripDraft = {
        id: newDraftId,
        ownerId: userId,
        name: destination,
        destination: destination || undefined,
        selectedPassportId: userProfile.defaultPassportId,
        ...metadata,
        startDate,
        endDate,
        currency,
        budget,
        expenses: [],
        companions: nextCompanions,
        tripScope: nextTripScope,
        tripTransport: nextTripTransport,
        shoppingList: [],
        /*
          On the draft, not set afterwards.

          Creating a trip hydrates from the draft, and hydrating resets
          planBrief like everything else — so a brief set before that call is
          wiped by it. Putting it on the draft is the only ordering that
          cannot be got wrong later.
        */
        planBrief: brief,
        /*
          The bookings the trip was created from, on the trip.

          「我剛從這邊上傳機票 有成功建立旅冊 但是沒有將航班資訊放入行程表」 — the
          import derived the dates and the destination from these flights and
          then threw the flights away, so the traveller watched a trip appear
          out of their ticket and arrive with no ticket in it.

          On the draft for the same reason `planBrief` is: hydrating resets
          both, so anything set after that call is wiped by it. This is the
          only ordering that cannot be got wrong later.

          Converted with the same functions the upload cards use, so what
          lands is the same record however it arrived.
        */
        ...importedBookingsForDraft(),
        createdAt: now,
        updatedAt: now,
      };
      setDrafts((prev) => [...prev, newDraft]);
      /*
        「我建立沖繩行程 裏面有這個機票資訊」 — and the flights in it were the
        Busan trip's: TPE→PUS on 10/02 and back on 10/07, inside a brand new
        Okinawa trip, both marked 已儲存.

        This block used to hand-reset the per-trip state, and the list was
        five short: flightAnchors, flightMode, savedInspirations,
        settlementBatches and companions all survived from whichever trip was
        open before. The autosave effect then wrote them into the new draft,
        so they were not a stale screen — they became that trip's data and
        went to the cloud with it. Flight anchors also generate itinerary
        items, so an Okinawa day was being built around a Gimhae arrival.

        `hydrateDraft` already resets everything that effect writes; opening a
        saved trip has always gone through it. Creating one now does too, so
        the two paths cannot drift apart again — which is the actual defect
        here, not any one missing line.
      */
      hydrateDraft(newDraft);
      /*
        Spent, so cleared.

        Both of these are read only while `tripSetupMode === "create"`, and
        neither was cleared when a trip was actually created — so the next
        trip created on this device would have opened pre-filled with the
        last import's dates, and now its flights too. That is the same shape
        as 「我建立沖繩行程 裏面有這個機票資訊」, one state away.
      */
      setImportedTrip(null);
      setImportedBookings(null);
      /*
        Only what hydrating cannot know follows.

        The name, the passport and the phase all came back out of the draft,
        and the phase is better for it: this used to force 「pre」, which is
        wrong for a trip created with dates that have already started.
      */
      // Keep the saved destination's country so the planner can match this trip's
      // saved inspirations even when the place lookup returned nothing.
      if (pendingTripDestination?.country) setTravelCountry(pendingTripDestination.country);
      setPendingTripDestination(null);
      showToast(t('app.toast.tripCreated'));
    } else if (activeDraftId) {
      setDrafts((prev) =>
        prev.map((draft) =>
          draft.id === activeDraftId
            ? {
                ...draft,
                name: destination,
                destination: destination || undefined,
                ...(resolved
                  ? metadata
                  : {
                      destinationCountry: draft.destinationCountry,
                      destinationAddress: draft.destinationAddress,
                      destinationLatitude: draft.destinationLatitude,
                      destinationLongitude: draft.destinationLongitude,
                      destinationPlaceId: draft.destinationPlaceId,
                    }),
                startDate,
                endDate,
                currency,
                budget,
                companions: nextCompanions,
                tripScope: nextTripScope,
                tripTransport: nextTripTransport,
                updatedAt: new Date().toISOString(),
              }
            : draft,
        ),
      );
      showToast(t('app.toast.tripInfoUpdated'));
    } else if (currentLoadedTripId) {
      setTripHistory((prev) =>
        prev.map((trip) =>
          trip.id === currentLoadedTripId
            ? {
                ...trip,
                destination: destination || undefined,
                startDate,
                endDate,
                currency,
                budget,
                companions: nextCompanions,
                tripScope: nextTripScope,
                tripTransport: nextTripTransport,
              }
            : trip,
        ),
      );
      showToast(t('app.toast.tripInfoUpdated'));
    } else {
      showToast(t('app.toast.tripInfoUpdated'));
    }

    setTripDestination(destination);
    setTripStartDate(startDate);
    setTripEndDate(endDate);
    setTripCurrency(currency);
    setTripBudget(budget);
    setCompanions(nextCompanions);
    setTripScope(nextTripScope);
    setTripTransport(nextTripTransport);
    setViewMode("trip");
  };

  const handleDeleteHistory = (id: string) => {
    const target = tripHistory.find((trip) => trip.id === id);
    setConfirmRequest({
      title: t('app.confirm.deleteTripRecordTitle'),
      description: t('app.confirm.deleteTripRecordBody', { name: target?.name || t('app.label.thisTrip') }),
      confirmLabel: t('common.delete'),
      tone: "danger",
      icon: "trash",
      // Unrecoverable: the record lives only in this device's trippie_history
      // and nothing restores it. 「若刪除將完全無法恢復」 — so it is typed, not
      // tapped. A deleted trip *draft* deliberately does not come here: the
      // cloud still holds it and the recoverable-trip notice offers it back.
      requireTypedText: t('common.delete'),
      onConfirm: () => {
        setTripHistory((prev) => prev.filter((t) => t.id !== id));
        showToast(t('app.toast.tripRecordDeleted'), "error");
      },
    });
  };

  /**
   * Deletes one trip by its stable id.
   *
   * The write happens BEFORE any visible state moves, and the previous store is
   * restored if it fails, so a storage error leaves the card, the active trip
   * and the workspace exactly as they were rather than half-cleared. The caller
   * owns the confirmation; this function assumes the user already said yes.
   *
   * Returns false when nothing was deleted, so the UI can surface an error.
   */
  const handleDeleteDraft = (id: string): boolean => {
    const plan = planTripDeletion(drafts, activeDraftId, id);
    if (!plan.target) return false;

    // Snapshot for rollback: writeDraftStore has already replaced both keys by
    // the time a later failure could surface, so we restore them ourselves.
    const previousDrafts = drafts;
    const previousActiveDraftId = activeDraftId;

    /*
      `writeDraftStore` reports rather than throws — see its own comment — so
      the rollback is driven by the result. It used to be driven by the throw,
      which is also what turned a full device into a white screen somewhere
      else entirely.
    */
    if (writeDraftStore(plan.remainingDrafts, plan.nextActiveDraftId).saved === false) {
      // The restore may fail too; state below is untouched either way.
      writeDraftStore(previousDrafts, previousActiveDraftId);
      showToast(t('app.error.tripDeleteFailed'), "error");
      return false;
    }

    /*
      Recorded only once the delete itself has stuck.

      Marking it before writeDraftStore would leave a trip present on the
      device and refused by the merge — visible, undeletable, and invisible to
      the thing meant to restore it.
    */
    rememberDeletedTrip(id);

    /*
      And remove the row, where that is what was actually asked.

      「這個我已經刪除了」, about trips that had been deleted and come back. The
      tombstone keeps them off this device; for a trip that is yours and has
      nobody else on it, keeping the row alive means the delete did not happen
      — it is still on the laptop, offered back at the next sign-in.

      Fired after the local delete has stuck, and not awaited: the trip is gone
      from this phone either way, and a slow network should not hold up the
      screen. RLS refuses a delete that is not the owner's, so the worst case
      of a wrong reading here is a no-op.
    */
    if (tripDeletionReach(plan.target, authUser?.id, { syncAvailable: isSyncAvailable() }) === 'cloud') {
      void deleteTripRow(id);
    }

    setDrafts(plan.remainingDrafts);

    if (plan.draftToHydrate) {
      hydrateDraft(plan.draftToHydrate);
    } else if (plan.clearWorkspace) {
      setForceDraftEmptyState(true);
      isHydratingTripRef.current = false;
      setActiveDraftId(null);
      setCurrentLoadedTripId(null);
      setDraftName("");
      setTripDestination("");
      setTripStartDate("");
      setTripEndDate("");
      setExpenses([]);
      setCompanions([]);
      setShoppingList([]);
      setItinerary([]);
      setCurrentPhase("pre");
      setTravelCountry("");
      setComparisonCountryCode("");
      setTaxRule(null);
      setVisaInfo(null);
      setTravelRules(undefined);
    }

    setViewMode("bookshelf");
    showToast(t('app.toast.tripDeleted'), "error");
    return true;
  };

  const handleCloneTrip = (publicTrip: PublicTrip) => {
    setConfirmRequest({
      title: t('app.confirm.cloneTripTitle'),
      description: t('app.confirm.cloneTripBody', { name: publicTrip.name }),
      confirmLabel: t('common.copy'),
      tone: "neutral",
      icon: "copy",
      onConfirm: () => performCloneTrip(publicTrip),
    });
  };

  const performCloneTrip = (publicTrip: PublicTrip) => {
    // Clone expenses but reset IDs and dates
    const today = new Date().toISOString().split("T")[0];
    const clonedExpenses: Expense[] = publicTrip.expenses.map((e) => ({
      ...e,
      id: generateId(),
      date: today,
      needsReview: true, // Mark for review since dates/rates might change
    }));

    const now = new Date().toISOString();
    const clonedDraft: TripDraft = {
      id: generateId(),
      ownerId: userId,
      name: t('app.label.copiedFrom', { name: publicTrip.name }),
      destination: publicTrip.destination,
      startDate: "",
      endDate: "",
      expenses: clonedExpenses,
      companions: [],
      shoppingList: publicTrip.shoppingList || [],
      travelCountry: publicTrip.taxRule?.country,
      taxRule: publicTrip.taxRule,
      visaInfo: publicTrip.visaInfo,
      createdAt: now,
      updatedAt: now,
    };
    setDrafts((prev) => [...prev, clonedDraft]);
    hydrateDraft(clonedDraft);
    setViewMode("trip");
    showToast(t('app.toast.tripCloned'));
  };

  const handleGenerateTravelBook = async () => {
    if (expenses.length < 3) {
      showToast(t('app.error.tooFewExpensesForMemoir'), "error");
      return;
    }

    showToast(t('app.toast.memoirGenerating'));
    const currentTrip: Trip = {
      id: activeDraftId || currentLoadedTripId || "draft",
      ownerId: userId,
      name: currentTripName,
      destination: tripDestination || undefined,
      startDate: tripStartDate,
      endDate: tripEndDate,
      expenses,
      companions,
      shoppingList,
      totalCost: expenses.reduce((sum, e) => sum + e.twdAmount, 0),
      archivedAt: new Date().toISOString(),
    };

    const book = await generateTravelBook(currentTrip);
    if (book) {
      setTravelBook(book);
      if (currentLoadedTripId && book.tripId === currentLoadedTripId) {
        setTripHistory((previous) =>
          previous.map((trip) =>
            trip.id === currentLoadedTripId
              ? { ...trip, travelBook: book }
              : trip,
          ),
        );
      }
      setIsTravelBookOpen(true);
      // Reward points for using AI
      setUserProfile((prev) => ({ ...prev, points: prev.points + 100 }));
    } else {
      showToast(t('app.error.generationFailed'), "error");
    }
  };

  // Pulled once signed in, so a request published on another device is here.
  useEffect(() => {
    if (!authUser?.id) {
      setServiceRequests([]);
      return;
    }
    fetchMyServiceRequests().then((result) => {
      if (result.status === "ok") setServiceRequests(result.data);
    });
  }, [authUser?.id]);

  /**
   * What this traveller actually spends per day, counted from their own past
   * trips. Given to the planner as context so a plan is sized to them, worded
   * as an observation rather than a budget they stated.
   */
  const budgetBrief = useMemo(() => {
    const days = (start?: string, end?: string) => {
      if (!start || !end) return 0;
      const from = new Date(`${start}T00:00:00`).getTime();
      const to = new Date(`${end}T00:00:00`).getTime();
      if (Number.isNaN(from) || Number.isNaN(to) || to < from) return 0;
      return Math.round((to - from) / 86400000) + 1;
    };
    return spendingProfileBrief(
      spendingProfile(
        drafts
          .filter((draft) => draft.id !== activeDraftId)
          .map((draft) => ({ expenses: draft.expenses || [], days: days(draft.startDate, draft.endDate) })),
      ),
    );
  }, [drafts, activeDraftId]);

  /**
   * What the traveller did with the plans they were shown.
   *
   * Recorded raw and fails soft: nobody choosing a ski plan should ever see an
   * error because an analytics write failed. No label is derived here — one
   * evening's choice is not who somebody is.
   */
  // Invites. `invitingId` is the companion whose link is being minted, so the
  // row can say so rather than looking inert while the network works.
  const [invitingId, setInvitingId] = useState<string | null>(null);
  // The link, once minted, held so the modal can show it. Cleared when the
  // roster closes so an old invite is never sitting there next to a new one.
  const [inviteLink, setInviteLink] = useState<{ companionName: string; url: string } | null>(null);

  /**
   * Hands one companion a way into this trip.
   *
   * The link is put on screen rather than copied behind the traveller's back.
   * Safari drops the user-gesture the moment an await resolves, so a copy
   * fired after the round trip that mints the token silently fails on the
   * phones this trip runs on — and a toast claiming "copied" over an empty
   * clipboard is worse than no copy at all. The panel that appears has its
   * own share and copy buttons, each a fresh tap, and shows the URL so it can
   * always be moved by hand.
   */
  const handleInviteCompanion = async (companion: Companion) => {
    const tripId = activeDraftId || currentLoadedTripId;
    if (!tripId) {
      showToast(t('app.error.saveTripBeforeInvite'), "error");
      return;
    }
    if (!authUser?.id) {
      showToast(t('app.error.signInToInvite'), "error");
      return;
    }

    setInvitingId(companion.id);
    try {
      const result = await createInviteLink(tripId, companion.id);
      if (result.status !== "ok") {
        // The database function refuses for reasons the traveller can act on
        // — the trip or this companion has not reached the server yet — and
        // every one of them arrived as 「產生邀請連結失敗」, which says only
        // that it did not work.
        showToast(
          result.status === "unavailable"
            ? t('app.error.cloudNotConfiguredInvite')
            : inviteFailureMessage(result.message),
          "error",
        );
        return;
      }
      setInviteLink({
        companionName: companion.name,
        url: inviteLinkFor(result.data, window.location.origin),
      });
    } finally {
      setInvitingId(null);
    }
  };

  const recordPlanBehaviour = (
    type: PlanEventType,
    requestId: string,
    shown: ActivityPlanProposal[],
    option?: ActivityPlanProposal,
    itemIds: string[] = [],
    feedbackText?: string,
  ) => {
    if (!authUser?.id || !requestId) return;
    recordPlanEvent(
      buildPlanEvent({
        type,
        userId: authUser.id,
        tripId: activeDraftId || currentLoadedTripId || "",
        requestId,
        option,
        shownOptions: shown,
        resultingItineraryItemIds: itemIds,
        feedbackText,
        generateId,
      }),
    );
  };

  const handlePublishServiceRequest = (
    draft: Omit<ServiceRequest, "id" | "tripId" | "requestedByUserId" | "createdAt" | "status">,
  ) => {
    if (!authUser?.id) {
      showToast(t('app.error.signInToPublishRequest'), "error");
      return;
    }
    const request: ServiceRequest = {
      ...draft,
      id: generateId(),
      tripId: activeDraftId || currentLoadedTripId || "",
      requestedByUserId: authUser.id,
      status: "requested",
      createdAt: new Date().toISOString(),
    };
    // Shown immediately, pushed after: a network that is down must not lose the
    // request someone just wrote out. Publishing never touches the checklist —
    // the to-dos it names stay unticked until the traveller ticks them.
    setServiceRequests((prev) => [request, ...prev]);
    setViewMode("marketplace");
    publishServiceRequest(request).then((result) => {
      if (result.status === "error") {
        showToast(t('app.toast.requestCreatedNotSynced'), "error");
      }
    });
  };

  const handleDeleteServiceRequest = (requestId: string) => {
    setServiceRequests((prev) => prev.filter((request) => request.id !== requestId));
    deleteServiceRequest(requestId);
  };

  const handleRequestHumanHelp = (request: HelpRequest) => {
    setHelpRequest(request);
    setViewMode("marketplace");
  };

  const handleBookService = (service: MarketplaceService) => {
    if (userProfile.trippieCoins < service.price) {
      showToast(t('app.error.notEnoughCoins'), "error");
      return;
    }

    setConfirmRequest({
      title: t('app.confirm.bookServiceTitle'),
      description: t('app.confirm.bookServiceBody', { name: service.title, price: service.price }),
      confirmLabel: t('app.confirm.spendCoins', { price: service.price }),
      tone: "neutral",
      icon: "coins",
      onConfirm: () => {
        setUserProfile((prev) => ({
          ...prev,
          trippieCoins: prev.trippieCoins - service.price,
        }));
        showToast(t('app.toast.serviceBooked'));
      },
    });
  };

  const handleAddMarketplaceService = (
    service: Omit<MarketplaceService, "id" | "rating">,
  ) => {
    const newService: MarketplaceService = {
      ...service,
      id: generateId(),
      rating: 5.0,
    };
    setMarketplaceServices((prev) => [newService, ...prev]);
    showToast(t('app.toast.servicePublished'));
  };

  // Helper to get exchange rate synchronously
  const getRateForAutoSave = (
    currencyCode: string,
    paymentMethod: PaymentMethod,
    currentExpenses: Expense[],
  ) => {
    if (currencyCode === "TWD") return 1;

    if (paymentMethod === PaymentMethod.CASH_FOREIGN) {
      const exchanges = currentExpenses.filter(
        (e) => e.category === Category.EXCHANGE && e.currency === currencyCode,
      );
      if (exchanges.length > 0) {
        const totalForeign = exchanges.reduce(
          (acc, curr) => acc + curr.amount,
          0,
        );
        const totalCostTwd = exchanges.reduce(
          (acc, curr) => acc + curr.twdAmount,
          0,
        );
        if (totalForeign > 0) return totalCostTwd / totalForeign;
      }
    }

    const target = COMMON_CURRENCIES.find((c) => c.code === currencyCode);
    return target ? target.defaultRate : 1;
  };

  /**
   * Folds the pairs the reader chose, in whichever ledger holds them.
   *
   * Runs after the import has written everything, so it edits bills rather than
   * deciding whether they exist. The dropped reading goes; the surviving one
   * gains whatever the other knew, including its photograph — a merged record
   * is checked against the card slip, so the slip has to still be there.
   */
  const applyDuplicateMerges = (
    pairs: DuplicatePair[],
    mergeIndexes: number[],
  ) => {
    const dropped = new Set<string>();
    const merged = new Map<string, Expense>();
    mergeIndexes.forEach((index) => {
      const pair = pairs[index];
      if (!pair) return;
      dropped.add(pair.drop.id);
      merged.set(
        pair.keep.id,
        mergeDuplicate(merged.get(pair.keep.id) || pair.keep, pair.drop),
      );
    });
    if (dropped.size === 0) return;

    const settle = (list: Expense[]) =>
      list
        .filter((expense) => !dropped.has(expense.id))
        .map((expense) => merged.get(expense.id) || expense);

    setExpenses((prev) => settle(prev));
    // A receipt whose date put it in a finished trip was written there, so the
    // merge has to reach that trip too.
    setTripHistory((prev) =>
      prev.map((trip) => ({ ...trip, expenses: settle(trip.expenses) })),
    );
    showToast(t('app.toast.duplicateReceiptsMerged', { count: dropped.size }));
  };

  // Smart Scan Handler Logic - REFACTORED FOR BATCH PROCESSING
  const handleSmartScanBatch = async (
    files: FileList,
    /*
      How far through the pile it is.

      「解析到第幾張要顯示出來」 — nine receipts take long enough that a spinner
      alone is indistinguishable from a stuck screen, and the one question
      somebody staring at it has is whether it is still moving.
    */
    onProgress?: (done: number, total: number) => void,
  ) => {
    /*
      Shrunk before it is sent.

      「我剛上傳九張收據 無法解析」 — nine photographs straight off a phone camera
      are thirty megabytes, and they were being posted at full size, one after
      another, as base64 (a third larger again). The parser's own body limit is
      12mb and a single modern photo can approach it; nine in a row is more than
      the server should be asked to hold at once.

      Resized to a long edge of 1800 at high quality: twenty times smaller, and
      still enough resolution for 즉시환급 printed at six point.
    */
    const toBase64 = (file: File) =>
      readAndDownscale(file, RECEIPT_SCAN_OPTIONS).catch(() =>
        // A photo the browser cannot decode into a canvas is still worth
        // sending as it arrived — losing it outright helps nobody.
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.readAsDataURL(file);
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = (error) => reject(error);
        }),
      );

    // Temporary storage for results before updating state
    let newDraftExpenses: Expense[] = [];
    let historyUpdates: { id: string; expense: Expense }[] = [];
    let detectedCountry = "";
    let successCount = 0;

    // Helper to check if file belongs to a trip (by date)
    const findMatchingTripId = (date: string) => {
      return tripHistory.find((trip) => {
        if (trip.expenses.length === 0) return false;
        const start = trip.startDate;
        const end = trip.endDate;
        return date >= start && date <= end;
      })?.id;
    };

    // PROCESS FILES SEQUENTIALLY to avoid rate limits and logic race conditions
    onProgress?.(0, files.length);
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      try {
        const base64String = await toBase64(file);
        const base64Data = base64String.split(",")[1];
        /*
          The type of what is actually being sent.

          A downscale re-encodes to JPEG whatever went in, so a HEIC straight
          off an iPhone arrives as JPEG bytes under a label saying HEIC.
        */
        const mimeType = base64String.startsWith("data:")
          ? base64String.slice(5, base64String.indexOf(";")) || file.type
          : file.type;

        // Call AI
        const result = await parseImageExpenseWithGemini(base64Data, mimeType);

        if (result && result.amount) {
          const parsedAmount = result.amount;
          const parsedCurrency = result.currency?.toUpperCase() || "TWD";
          const parsedCategory =
            (Object.values(Category).find(
              (c) => c === result.category,
            ) as Category) || Category.OTHER;
          const parsedPayment =
            (Object.values(PaymentMethod).find(
              (p) => p === result.paymentMethod,
            ) as PaymentMethod) || PaymentMethod.CASH_TWD;
          const parsedDate =
            result.date || new Date().toISOString().split("T")[0];
          if (result.country && !detectedCountry)
            detectedCountry = result.country; // Capture first detected country

          const newExpenseId = generateId();

          // Check History Match
          const matchedTripId = findMatchingTripId(parsedDate);

          /*
            Which stage of the trip this bill belongs to.

            「上傳的收據要按照時間點歸帳 10/3根本還沒回國」 — it was decided by
            category, and the category lists overlap deliberately: 美妝保養,
            服飾鞋包 and 其他 all appear under 回國機場消費 because those are
            airport purchases, and also day-two purchases. 其他 is in all three
            lists and the checks ran in order, so it came out 'post' every time.

            Against the dates of whichever trip the receipt is landing in —
            the matched finished trip, or the one open now.
          */
          const destinationTrip = matchedTripId
            ? tripHistory.find((trip) => trip.id === matchedTripId)
            : undefined;
          const inferredPhase: Phase = phaseForExpenseDate(
            parsedDate,
            destinationTrip
              ? { startDate: destinationTrip.startDate, endDate: destinationTrip.endDate }
              : { startDate: tripStartDate, endDate: tripEndDate },
            parsedCategory,
          );

          if (matchedTripId) {
            // Get existing expenses for rate calc (need to find from history)
            const targetTrip = tripHistory.find((t) => t.id === matchedTripId);
            const existingExps = targetTrip ? targetTrip.expenses : [];
            const rate = getRateForAutoSave(
              parsedCurrency,
              parsedPayment,
              existingExps,
            );

            const newExpense: Expense = {
              id: newExpenseId,
              description: result.description || t('app.label.smartImportItem'),
              amount: parsedAmount,
              currency: parsedCurrency,
              exchangeRate: rate,
              twdAmount: parsedAmount * rate,
              category: parsedCategory,
              paymentMethod: parsedPayment,
              phase: inferredPhase,
              date: parsedDate,
              payerId: defaultPayerMemberId,
              beneficiaries: [defaultPayerMemberId],
              splitMethod: "EQUAL",
              splitAllocations: {},
              handlingFee: 0,
              // The receipt's own lines travel with the bill, on this path too:
              // a batch import that drops them records the same unreadable
              // total the parse was there to explain.
              ...(result.items?.length ? { receiptItems: result.items } : {}),
              ...(result.merchant ? { merchant: result.merchant } : {}),
              ...(result.merchantAddress ? { merchantAddress: result.merchantAddress } : {}),
              ...(result.merchantPlaceId ? {
                merchantPlaceId: result.merchantPlaceId,
                merchantLatitude: result.merchantLatitude,
                merchantLongitude: result.merchantLongitude,
              } : {}),
              ...(result.taxRefundedAtPurchase
                ? { taxRefundedAtPurchase: true, ...(result.taxRefundActual ? { taxRefundActual: result.taxRefundActual } : {}) }
                : {}),
              needsReview: result.isUncertain,
            };
            historyUpdates.push({ id: matchedTripId, expense: newExpense });
          } else {
            // Default to Current Draft (which might be empty/new)
            // We need to calculate rate based on *current accumulated draft* + *existing draft*
            const combinedDraft = [...expenses, ...newDraftExpenses];
            const rate = getRateForAutoSave(
              parsedCurrency,
              parsedPayment,
              combinedDraft,
            );

            const newExpense: Expense = {
              id: newExpenseId,
              description: result.description || t('app.label.smartImportItem'),
              amount: parsedAmount,
              currency: parsedCurrency,
              exchangeRate: rate,
              twdAmount: parsedAmount * rate,
              category: parsedCategory,
              paymentMethod: parsedPayment,
              phase: inferredPhase,
              date: parsedDate,
              payerId: defaultPayerMemberId,
              /*
                Whose bill it is, not whose trip it is.

                「分帳不用猜」. A batch import used to split every imported receipt
                across everybody on the trip the moment a companion existed, so
                ten photographs of one traveller's own shopping arrived as ten
                bills the other one owed half of. The model can read a total off
                a photograph; it cannot read who ate the meal.

                Unsplit, filed to whoever imported it. Splitting one bill
                afterwards is a few taps; finding the ten that were split by
                guess means re-reading every receipt.
              */
              beneficiaries: [defaultPayerMemberId],
              splitMethod: "EQUAL",
              splitAllocations: {},
              handlingFee: 0,
              // The receipt's own lines travel with the bill, on this path too:
              // a batch import that drops them records the same unreadable
              // total the parse was there to explain.
              ...(result.items?.length ? { receiptItems: result.items } : {}),
              ...(result.merchant ? { merchant: result.merchant } : {}),
              ...(result.merchantAddress ? { merchantAddress: result.merchantAddress } : {}),
              ...(result.merchantPlaceId ? {
                merchantPlaceId: result.merchantPlaceId,
                merchantLatitude: result.merchantLatitude,
                merchantLongitude: result.merchantLongitude,
              } : {}),
              ...(result.taxRefundedAtPurchase
                ? { taxRefundedAtPurchase: true, ...(result.taxRefundActual ? { taxRefundActual: result.taxRefundActual } : {}) }
                : {}),
              needsReview: result.isUncertain,
            };
            newDraftExpenses.push(newExpense);

            // Update Trip Dates if AI found explicit Travel Range (only if draft was empty)
            if (
              result.travelStartDate &&
              result.travelEndDate &&
              expenses.length === 0 &&
              newDraftExpenses.length === 1
            ) {
              setTripStartDate(result.travelStartDate);
              setTripEndDate(result.travelEndDate);
            }
          }
          successCount++;
        }
      } catch (e) {
        console.error(`Error parsing file ${file.name}`, e);
        // Continue to next file even if one fails
      }
      // Counted whether it read or not: the number says how far through the
      // pile this is, not how many of them worked.
      onProgress?.(i + 1, files.length);
    }

    /*
      Two photographs of one purchase.

      「一張是店家票據 一張是信用卡收據 會被建立成兩筆」. One purchase arriving as
      two bills inflates the trip's total and, on a shared ledger, what the
      other traveller owes.
    */
    const incoming = [
      ...newDraftExpenses,
      ...historyUpdates.map((update) => update.expense),
    ];
    const duplicates = findDuplicateReceipts({
      incoming,
      /*
        Compared only against the viewer's own history, for the same reason
        the ledger scan is: a receipt of theirs that looks like one of
        somebody else's is not an invitation to merge the two. The incoming
        receipts are theirs by definition — they just read them.
      */
      existing: viewerResolution.isResolved
        || !settlementMembers.some(member => member.type !== 'owner')
        ? [...expenses, ...tripHistory.flatMap((trip) => trip.expenses)]
          .filter(expense => isExpenseCreator({
            expense,
            viewerMemberId,
            viewerIsKnown,
            tripOwnerMemberId: activeOwnerMemberId,
          }))
        // Unresolved: the receipts just read are theirs either way, so those
        // are still compared with each other — but nothing in the ledger can
        // be attributed to them, so nothing in it is offered.
        : [],
    });
    /*
      Asked after the bills land, not instead of them.

      「還是卡在這」, twice. The import used to await the reader's answer before
      writing anything, which makes the whole operation hostage to one overlay
      rendering on one screen: when it did not, nine receipts that had already
      been read correctly sat in memory behind 整理中 and were lost to a
      force-quit. Importing is the thing that was asked for; merging is a
      correction, and a correction can happen a moment later.

      So the bills are written, and the question is asked over the top of them.
      Answering it merges what is already in the ledger — the same decision,
      with nothing riding on it.
    */
    if (duplicates.length > 0) {
      setDuplicatePrompt({
        pairs: duplicates,
        resolve: (mergeIndexes) => {
          setDuplicatePrompt(null);
          applyDuplicateMerges(duplicates, mergeIndexes);
        },
      });
    }

    // --- BATCH STATE UPDATES ---

    // 1. Update History
    if (historyUpdates.length > 0) {
      setTripHistory((prev) =>
        prev.map((trip) => {
          const updatesForThisTrip = historyUpdates
            .filter((u) => u.id === trip.id)
            .map((u) => u.expense);
          if (updatesForThisTrip.length > 0) {
            return {
              ...trip,
              expenses: [...trip.expenses, ...updatesForThisTrip],
            };
          }
          return trip;
        }),
      );
    }

    // 2. Update Draft
    if (newDraftExpenses.length > 0) {
      if (!activeDraftId) {
        const now = new Date().toISOString();
        const importedDraft: TripDraft = {
          id: generateId(),
          ownerId: userId,
          name: t('app.label.newTripNamed', { date: new Date().toISOString().split("T")[0], country: detectedCountry }).trim(),
          destination: detectedCountry || undefined,
          startDate: "",
          endDate: "",
          expenses: newDraftExpenses,
          companions: [],
          shoppingList: [],
          travelCountry: detectedCountry || undefined,
          createdAt: now,
          updatedAt: now,
        };
        setDrafts((prev) => [...prev, importedDraft]);
        hydrateDraft(importedDraft);
      }

      // If we detected a country and it hasn't been set for the current trip
      if (detectedCountry && !travelCountry) {
        if (!tripDestination) setTripDestination(detectedCountry);
        setTravelCountry(detectedCountry);
        showToast(t('app.toast.countryDetected', { country: detectedCountry }));

        fetchTaxRefundRules(detectedCountry).then((rule) => {
          if (rule) {
            setTaxRule(rule);
            showToast(t('app.toast.taxRuleApplied', { country: detectedCountry }));
          }
        });

        // RESTORED: Trigger Visa Check
        setTimeout(() => setIsVisaModalOpen(true), 1200);
      }

      // Set default name if fresh
      if (expenses.length === 0 && !draftName) {
        const nameCountry = detectedCountry || "";
        setDraftName(
          t('app.label.newTripNamed', { date: new Date().toISOString().split("T")[0], country: nameCountry }).trim(),
        );
      }

      // Determine phase based on last added item
      const lastPhase = newDraftExpenses[newDraftExpenses.length - 1].phase;
      setCurrentPhase(lastPhase);

      if (activeDraftId) {
        setExpenses((prev) => [...prev, ...newDraftExpenses]);
      }
    }

    // 3. Navigation & Feedback Logic
    if (successCount === 0) {
      // Why, where the server said why. 「請重試」 on a 12mb payload or an
      // exhausted quota is advice that cannot work.
      const reason = lastExpenseIntakeFailure();
      showToast(reason ? t('app.error.notRecognizedReason', { reason }) : t('app.error.noImageRecognized'), "error");
      return;
    }

    // Scenario A: All went to ONE specific history trip
    const uniqueHistoryIds = Array.from(
      new Set(historyUpdates.map((u) => u.id)),
    );

    if (newDraftExpenses.length === 0 && uniqueHistoryIds.length === 1) {
      // Restore that trip and open it
      const tripId = uniqueHistoryIds[0];
      const targetTrip = tripHistory.find((t) => t.id === tripId);
      // We need the *updated* trip, but state update is async.
      // We can manually reconstruct the open state.
      if (targetTrip) {
        // Re-merge the new expenses we just calculated
        const addedExpenses = historyUpdates
          .filter((u) => u.id === tripId)
          .map((u) => u.expense);
        const mergedExpenses = [...targetTrip.expenses, ...addedExpenses];

        // Call restore logic manually
        setExpenses(mergedExpenses);
        setCompanions(targetTrip.companions || []);
        setShoppingList(
          targetTrip.shoppingList
            ? migrateShoppingList(targetTrip.shoppingList)
            : [],
        );
        setCurrentLoadedTripId(targetTrip.id);
        setTripStartDate(targetTrip.startDate);
        setTripEndDate(targetTrip.endDate);
        setTripDestination(
          targetTrip.destination || targetTrip.taxRule?.country || "",
        );
        if (targetTrip.taxRule) {
          setTaxRule(targetTrip.taxRule);
          setTravelCountry(targetTrip.taxRule.country);
        }
        if (targetTrip.visaInfo) setVisaInfo(targetTrip.visaInfo);

        setViewMode("trip");
        showToast(t('app.toast.importedIntoTrip', { count: successCount, name: targetTrip.name }));
        return;
      }
    }

    // Scenario B: All went to Draft (or Mixed, but we prioritize opening draft if it was empty)
    if (newDraftExpenses.length > 0 && uniqueHistoryIds.length === 0) {
      // Just open the draft
      setViewMode("trip");
      showToast(t('app.toast.importedIntoDraft', { count: successCount }));
      return;
    }

    // Scenario C: Mixed (Some to history, some to draft) OR Multiple Histories
    // Stay on bookshelf and show summary
    let msg = t('app.toast.receiptsProcessed', { count: successCount });
    if (newDraftExpenses.length > 0)
      msg += t('app.toast.receiptsIntoDraft', { count: newDraftExpenses.length });
    if (historyUpdates.length > 0) msg += t('app.toast.receiptsIntoHistory', { count: historyUpdates.length });

    showToast(msg);
    // Do not change viewMode, stay on bookshelf to let user choose
  };

  const handleExport = () => {
    const headers = [
      t('app.csv.date'),
      t('app.csv.phase'),
      t('app.csv.category'),
      t('app.csv.paymentMethod'),
      t('app.csv.item'),
      t('app.csv.originalAmount'),
      t('app.csv.currency'),
      t('app.csv.rate'),
      t('app.csv.feeTwd'),
      t('app.csv.totalTwd'),
      t('app.csv.payer'),
      t('app.csv.beneficiaries'),
    ];
    const csvContent = [
      headers.join(","),
      ...expenses.map((e) => {
        const payerName = isOwnerIdentity(e.payerId)
          ? t('app.label.me')
          : companions.find((c) => c.id === e.payerId)?.name || t('app.label.unknownPerson');
        let beneficiaryInfo = "";

        if (e.splitMethod === "EQUAL") {
          beneficiaryInfo = e.beneficiaries
            .map((id) =>
              isOwnerIdentity(id)
                ? t('app.label.me')
                : companions.find((c) => c.id === id)?.name || "",
            )
            .join(";");
        } else {
          beneficiaryInfo = Object.entries(e.splitAllocations)
            .map(([id, amount]) => {
              const name = isOwnerIdentity(id)
                ? t('app.label.me')
                : companions.find((c) => c.id === id)?.name || t('app.label.unknownPerson');
              return `${name}:$${Math.round(amount as number)}`;
            })
            .join(";");
        }

        return [
          e.date,
          e.phase === "pre"
            ? t('app.csv.phasePre')
            : e.phase === "during"
              ? t('app.csv.phaseDuring')
              : t('app.csv.phasePost'),
          e.category,
          e.paymentMethod,
          `"${e.description}"`,
          e.amount,
          e.currency,
          e.exchangeRate,
          e.handlingFee || 0,
          e.twdAmount,
          payerName,
          `"${beneficiaryInfo}"`,
        ].join(",");
      }),
    ].join("\n");

    const blob = new Blob(["\uFEFF" + csvContent], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Trippie_Expenses_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
  };

  /** Posts written by whoever is signed in here, newest first. */
  const myCommunityPosts = communityPosts
    .filter((post) => post.creatorId === currentUserId)
    .sort((a, b) =>
      (b.publishedAt || b.createdAt).localeCompare(a.publishedAt || a.createdAt),
    );

  /**
   * Public or not, using the state the feed already reads.
   *
   * The feed shows published posts only, so unpublishing is what 不公開 means;
   * nothing new has to be kept in step with it.
   */
  const handleTogglePostVisibility = (postId: string) => {
    let nowPublic = false;
    setCommunityPosts((current) =>
      current.map((post) => {
        if (post.id !== postId) return post;
        nowPublic = post.status !== "published";
        // Annotated, not inferred: without it the object literal widens
        // `status` to `string` and a typo like "publish" would compile and
        // silently drop the post out of the feed's `status === 'published'`
        // filter. The annotation is what makes this assignment checked.
        const next: CommunityPost = {
          ...post,
          status: nowPublic ? "published" : "draft",
          publishedAt: nowPublic ? post.publishedAt || new Date().toISOString() : post.publishedAt,
          updatedAt: new Date().toISOString(),
        };
        syncPostUp(next);
        return next;
      }),
    );
    showToast(nowPublic ? t('app.toast.postMadePublic') : t('app.toast.postMadePrivate'));
  };

  /**
   * Comments live in their own store, so writing one never rewrites the post:
   * two people typing at once would otherwise have one save a whole post
   * object over the other's.
   */
  const handleAddComment = (postId: string, content: string) => {
    const comment = buildComment({
      postId,
      authorId: currentUserId,
      authorName: authProfile?.displayName || userProfile.name || t('app.label.traveller'),
      authorAvatar: authProfile?.avatarUrl || userProfile.avatar,
      content,
    });
    if (!comment) return;
    setPostComments((current) => {
      const next = [...current, comment];
      savePostComments(next);
      return next;
    });
    if (isSyncAvailable() && authUser?.id) void pushComment(comment);
  };

  const handleDeleteComment = (comment: PostComment) => {
    setConfirmRequest({
      title: t('app.confirm.deleteCommentTitle'),
      description: t('app.confirm.irreversible'),
      confirmLabel: t('common.delete'),
      tone: "danger",
      icon: "trash",
      // The dialog already said 「刪除後無法復原」 and then took a single tap.
      // Saying it and not gating it is worse than not saying it.
      requireTypedText: t('common.delete'),
      onConfirm: () => {
        setPostComments((current) => {
          const next = current.filter((item) => item.id !== comment.id);
          savePostComments(next);
          return next;
        });
        if (isSyncAvailable() && authUser?.id) void deleteRemoteComment(comment.id);
      },
    });
  };

  const handleDeleteCommunityPost = (post: CommunityPost) => {
    setConfirmRequest({
      title: t('app.confirm.deletePostTitle'),
      description: t('app.confirm.deletePostBody', { name: post.title || t('app.label.untitledPost') }),
      confirmLabel: t('common.delete'),
      tone: "danger",
      icon: "trash",
      // Local removal plus deleteRemotePost: gone for every reader, with no
      // tombstone that could put it back.
      requireTypedText: t('common.delete'),
      onConfirm: () => {
        setCommunityPosts((current) => current.filter((item) => item.id !== post.id));
        if (isSyncAvailable() && isPushablePost(post, authUser?.id)) void deleteRemotePost(post.id);
        showToast(t('app.toast.postDeleted'), "error");
      },
    });
  };

  /**
   * Which stage a newly recorded expense belongs to.
   *
   * One rule in one place. Five call sites had their own copy, and the ones
   * behind the ＋ sheet read the overview's stage instead of the ledger's — so
   * adding an expense from 記帳 ＞ 旅行中 offered 機票、簽證、保險, the 行前
   * categories, because the trip has not departed yet.
   */
  /**
   * The day a quick-added itinerary item should land on.
   *
   * 「新增行程要點哪一個」 — from the global menu there is no day in hand, so it
   * is today when today is part of the trip, and the trip's first day otherwise.
   * Someone adding on the move means now; someone planning ahead means the start.
   */
  const dayForQuickItineraryAdd = (): string | undefined => {
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const withinTrip =
      (!tripStartDate || today >= tripStartDate) && (!tripEndDate || today <= tripEndDate);
    return withinTrip ? today : tripStartDate || undefined;
  };

  /** Opens the itinerary add form on that day, from anywhere. */
  const openQuickItineraryAdd = () => {
    setIsGlobalActionOpen(false);
    setAppSection("trips");
    setViewMode("trip");
    setWorkspaceSection("planning");
    setItineraryFormDate(dayForQuickItineraryAdd());
    setItineraryFormItem(null);
  };

  const phaseForNewExpense = (): Phase => {
    const stage = workspaceSection === "records" ? walletPhase : currentPhase;
    return stage === "return" || stage === "summary" ? "post" : (stage as Phase);
  };

  const handleAddCustomCategory = (phase: Phase, name: string) => {
    setCustomCategories((current) => {
      const next = addCustomCategory(current, phase, name);
      if (next === current) {
        showToast(t('app.error.categoryExists'), "error");
        return current;
      }
      saveCustomCategories(next);
      return next;
    });
  };

  /**
   * Removing a category never touches expenses already recorded under it.
   * Deleting a label should not rewrite history, and the report still shows
   * what that money was spent on.
   */
  const handleRemoveCustomCategory = (phase: Phase, name: string) => {
    setCustomCategories((current) => {
      const next = removeCustomCategory(current, phase, name);
      saveCustomCategories(next);
      return next;
    });
  };

  const handleQuickAdd = (category: Category) => {
    setExpenseFormPhase(phaseForNewExpense());
    setInitialFormCategory(category);
    setIsFormOpen(true);
  };

  const handleWorkspacePhaseChange = (phase: Phase) => {
    setWorkspaceSection("overview");
    setCurrentPhase(phase);
  };

  const handleWorkspaceQuickAdd = (category?: Category) => {
    setExpenseFormPhase(phaseForNewExpense());
    if (category) setInitialFormCategory(category);
    setIsFormOpen(true);
  };

  // Delete requested from inside the edit modal: close the form first, then run
  // the ordinary delete request so the same permission check and confirmation
  // popup apply. There is no second delete path.
  const handleRequestDeleteFromForm = (expenseId: string) => {
    handleCloseForm();
    handleDeleteExpense(expenseId);
  };

  const handleCloseForm = () => {
    setIsFormOpen(false);
    setIsProposalMode(false);
    setTimeout(() => {
      setInitialFormCategory(undefined);
      setInitialFormDescription(undefined);
      setInitialFormAmount(undefined);
      setInitialFormCurrency(undefined);
      setFormLinkedItemId(undefined);
      setEditingExpense(undefined);
      setExpenseFormPhase(undefined);
    }, 300);
  };

  /*
    The ledger with its stars on.

    「星等放在這」 — one place puts them back, so every screen that reads a
    bill reads the same bill. See `statedRatings` for why they are not on the
    expense itself yet.
  */
  const filteredExpenses = ratedExpenses.filter((e) => e.phase === currentPhase);

  // Dynamic Title for Shopping Panel
  let shoppingPanelTitle = t('app.shopping.titleDefault');
  if (currentPhase === "pre") shoppingPanelTitle = t('app.shopping.titlePre');
  if (currentPhase === "post") shoppingPanelTitle = t('app.shopping.titlePost');

  // --- RENDER ---

  /*
    旅途安心, rendered the way the saved-destination detail below is: opened
    off a piece of state and returning to the trip, rather than a new entry in
    the `viewMode` union — it belongs to the trip it was opened from.

    The country comes from the trip, with `travelCountry` behind it, and
    nothing substitutes a guess when both are empty: the screen says it does
    not know and offers the picker. See Q1=A.
  */
  if (isSosOpen) {
    return (
      <TravelSosScreen
        country={tripDestinationDraft?.destinationCountry || travelCountry || undefined}
        /*
          The trip has no city field — `destination` is what the traveller
          wrote, which is the nearest honest thing to the mockup's 日本・東京.
          The screen drops it when it just repeats the country.
        */
        city={tripDestination}
        onBack={() => setIsSosOpen(false)}
        /*
          T1 has no picker of its own yet, so 變更地點 opens the destination
          settings the trip already has. One place where the trip's country is
          set — a second picker would be a second answer to the same question.
        */
        onChangePlace={() => { setIsSosOpen(false); setIsTravelIdentityOpen(true); }}
        /*
          Who the traveller is, for the one block that depends on it. A dual
          national holds two books and 駐外協助 has to name both — the numbers
          above it do not change, because they belong to the place.
        */
        passports={profilePassports}
        defaultPassportId={userProfile.defaultPassportId}
      />
    );
  }

  if (selectedSavedDestination) {
    const destinationItems = savedTravelInspirations.filter(
      (item) =>
        /*
          Matched the way the cards are grouped, not by exact text.

          「黃色點進去是空白的」 — the home screen groups 日本 and Japan as one
          country, so a card can stand for records written both ways; an
          equality test here then finds only half of them, or none.
        */
        sameCountry(item.country, selectedSavedDestination.country) &&
        item.city.trim().toLowerCase() === selectedSavedDestination.city.trim().toLowerCase(),
    );
    return (
      <SavedTravelDestinationDetail
        /*
          「若某次旅行有去過。要記錄：去的時間，並標註『已訪』」. Derived from the
          traveller's own journeys plus the trip open now, so a place visited on
          this trip's earlier days counts too.
        */
        /*
          「若在收藏中 有這個地點 應該要在收藏中可以看到我去的紀錄」 — the same
          journeys the 已訪 chip is derived from, so the chip and the record
          below it can never disagree about which trip took him there.
        */
        myTrips={[...tripHistory, { name: currentTripName, itinerary }]}
        journals={journals}
        visits={visitsByPlace(
          [...tripHistory, { name: currentTripName, itinerary }],
          new Date().toISOString().slice(0, 10),
          statedVisits,
          /*
            「已訪太少了吧 有缺」 — a bill tied to a place is the traveller
            saying which door the money went through, and it was the one
            signal this chip ignored.

            Every trip's bills, not only the open one: a place paid for in
            March is still a place he has been.
          */
          [...tripHistory.flatMap((trip) => trip.expenses ?? []), ...expenses],
        )}
        /*
          「下方兩個我去過了」 — a place no trip in this app ever took him to.
          Derivation cannot know that, and the collection is his.
        */
        onToggleVisited={(place) =>
          setStatedVisits((current) =>
            toggleStatedVisit(place, current, new Date().toISOString().slice(0, 10)))}
        /*
          「這裡也要可以手動與讀取截圖來加入旅行靈感」 — the same two handlers the
          planner uses, so a place added here is a place added anywhere.
        */
        onAddSavedPlace={handleAddSavedPlace}
        onSaveScreenshotPlaces={handleSaveScreenshotPlaces}
        /*
          「不是我的備註，是我從旅人筆記的資訊，我覺得要區分」 — so the card can
          tell whose observation each note is.
        */
        viewerUserId={userId}
        /*
          Who is reading, and what the travellers are called.

          「因為這個餐廳是朋友結帳」 — without these the saved place reported
          the whole bill as this traveller's spending.
        */
        viewerMemberId={viewerMemberId}
        ownerMemberId={activeOwnerMemberId}
        memberNames={Object.fromEntries(
          settlementMembers.map((member) => [member.id, member.name]),
        )}
        placeJournals={placeJournals}
        {...(authUser?.id ? { onSaveMyRecord: handleSaveMyPlaceRecord } : {})}
        /*
          The open trip's bills plus everything already filed, so a place
          visited on a finished trip still shows what it cost.
        */
        expenses={[...ratedExpenses, ...tripHistory.flatMap((trip) => trip.expenses || [])]}
        /*
          Fills in the `merchantPlaceId` a receipt scan could not. The field
          already exists and is already the join; what was missing was a way to
          answer it by hand when the printed address resolved to nothing.
        */
        onLinkExpense={(expenseId, place) => {
          setExpenses((current) => current.map((expense) => (expense.id === expenseId
            ? {
              ...expense,
              ...(place.placeId ? { merchantPlaceId: place.placeId } : {}),
              ...(typeof place.latitude === "number" && typeof place.longitude === "number"
                ? { merchantLatitude: place.latitude, merchantLongitude: place.longitude }
                : {}),
            }
            : expense)));
          showToast(t('app.toast.linkedToPlace', { name: place.placeName }));
        }}
        /*
          「這在釜山 我無法改」 — a record bound to the wrong place is missing
          nothing, so every repair built around 「what is incomplete」 skipped it.
          The same writer the planner's lookup uses, stamped like any other
          resolve so the backfill stops offering it afterwards.
        */
        /*
          Handed straight over, not copied field by field. The list above used
          to omit `primaryType`, so re-pointing a place wrote every fact about
          it except the one that decides its 🏷️ tag.
        */
        onRebindPlace={(inspirationId, resolved) =>
          handleResolveInspirationPlace([inspirationId], resolved)}
        onUpdateNotes={(inspirationId, notes) =>
          setSavedTravelInspirations((current) =>
            current.map((inspiration) =>
              inspiration.id === inspirationId ? { ...inspiration, notes } : inspiration))}
        country={selectedSavedDestination.country}
        city={selectedSavedDestination.city}
        items={destinationItems}
        communityPosts={communityPosts}
        onBack={() => setSelectedSavedDestination(null)}
        onRemove={removeSavedTravelInspiration}
        onResolveItem={resolveSavedTravelInspiration}
        onOpenCommunityPost={openSourceCommunityPost}
        onCreateTrip={handleCreateTripFromSavedDestination}
      />
    );
  }

  /*
    Somebody else's collection, over whatever this app was showing.

    Before every other branch, because the person who opened this link came
    for one thing and may not have an account at all. Closing it returns them
    to the app they were already in rather than to a dead end.
  */
  if (visitingLink && !visitClosed) {
    return (
      <PublicCollectionView
        collection={visiting ?? undefined}
        notFound={visiting === null}
        loading={visiting === undefined}
        held={savedTravelInspirations}
        signedIn={authStatus === "authenticated"}
        onSignIn={() => {
          setAppSection("profile");
          setAccountView("landing");
          setVisitClosed(true);
        }}
        onSave={handleSaveFromCollection}
        onClose={() => setVisitClosed(true)}
      />
    );
  }

  /*
    Somebody else's trip, when the app was opened on their link.

    Above the app rather than inside it, like the collection link: whoever
    opened this has not chosen a section, and closing it drops them into the
    app they were already in rather than a dead end.
  */
  if (visitingTripLink && !tripVisitClosed) {
    return (
      <>
        <PublicTripView
          trip={visitingTrip ?? undefined}
          notFound={visitingTrip === null}
          loading={visitingTrip === undefined}
          savedStopIds={savedTravelInspirations
            .map((place) => place.placeId)
            .filter((id): id is string => Boolean(id))}
          signedIn={authStatus === "authenticated"}
          onSignIn={() => {
            setAppSection("profile");
            setAccountView("landing");
            setTripVisitClosed(true);
          }}
          onSaveStop={(stop) => handleSaveFromPublishedTrip([stop])}
          onSaveTrip={handleSaveFromPublishedTrip}
          onAddStopToTrip={(stop) => setAddingStop(stop)}
          onClose={() => setTripVisitClosed(true)}
        />
        {addingStop && (
          <AddStopToTripSheet
            stop={addingStop}
            sourceLabel={visitingTrip ? t('app.label.fromTrip', { name: visitingTrip.name }) : undefined}
            trips={drafts}
            onAdd={(choice) => handleAddStopToTrip(addingStop, choice)}
            onClose={() => setAddingStop(null)}
          />
        )}
      </>
    );
  }

  if (
    appSection === "community" ||
    appSection === "services" ||
    appSection === "profile"
  ) {
    if (appSection === "profile") {
      /*
        A friend's page, over the account screen it was opened from.

        「點擊這個好友可以看到他公開的主頁還有我們的共同旅行紀錄」. Nothing is
        fetched for it: the posts are filtered out of the feed this device
        already holds and the trips out of its own trip list. A screen that
        re-asks for what is in memory is a second answer waiting to disagree.
      */
      if (profileFriend)
        return (
          <div className="min-h-screen bg-[#f7f8fc]">
          <FriendProfileScreen
            person={profileFriend}
            posts={communityPosts.filter(
              (post) => post.creatorId === profileFriend.id && post.status === "published",
            )}
            sharedTrips={tripsWithFriend(
              [...drafts, ...tripHistory] as never,
              profileFriend.id,
            )}
            publishedTrips={profilePublished.trips}
            publishedCollections={profilePublished.collections}
            counts={profilePublished.counts}
            /*
              Their published trip, opened the way a stranger opens it: by
              its own link. The reader's screen is `PublicTripView`, which
              applies their 公開內容 switches — opening it as a trip of this
              traveller's own would show fields they never shared.
            */
            onOpenPublishedTrip={(tripId) => {
              window.location.search = `?tr=${encodeURIComponent(tripId)}`;
            }}
            onOpenPublishedCollection={(collectionId) => {
              window.location.search = `?c=${encodeURIComponent(collectionId)}`;
            }}
            onBack={() => setProfileFriend(null)}
            onOpenPost={(postId) => {
              if (!communityPosts.some((post) => post.id === postId)) return;
              setProfileFriend(null);
              setSelectedCommunityPostId(postId);
              setCommunityView("detail");
              setAppSection("community");
              setViewMode("community");
            }}
            onOpenTrip={(tripId) => {
              const finished = tripHistory.find((item) => item.id === tripId);
              setProfileFriend(null);
              if (finished) { handleOpenCompletedTrip(finished); return; }
              /*
                Opened through `handleOpenDraft`, which is what 「open a trip」
                means in this app.

                I wrote `setActiveDraftId` here and nothing else, which points
                the persistence effect at another trip while every live state
                still holds the one on screen — and that effect writes the
                name, the dates, the expenses and the itinerary onto whatever
                `activeDraftId` names. Opening 釜山 from this page rewrote it
                as 東京. 「怎麼變東京了」.

                Setting the id is not opening a trip. Loading it is.
              */
              setAppSection("trips");
              handleOpenDraft(tripId);
            }}
          />
          {/*
            The bar stays. Every other screen in this section has it, and a
            page that takes it away makes 「where am I」 a question with one
            answer: the ← in the corner. See `BOTTOM_NAV_CLEARANCE`, which
            this screen already leaves room for.
          */}
          <AppBottomNav
            active="profile"
            onChange={(section) => {
              setProfileFriend(null);
              setAppSection(section);
              if (section === "community") setViewMode("community");
              if (section === "trips") setViewMode("bookshelf");
            }}
            onPlus={() => setIsGlobalActionOpen(true)}
          />
          </div>
        );
      if (accountView === "landing")
        return (
          <div className="min-h-screen bg-[#f7f8fc]">
            <OwnershipDebugPanel
              authStatus={authStatus}
              authUserId={authUser?.id}
              anonymousUserId={anonymousUserId}
              currentUserId={currentUserId}
              saveDebug={ownershipSaveDebug}
              pipelineDebug={savePipelineDebug}
              migrationDebug={ownershipMigrationDebug}
            />
            <AuthLandingScreen
              onBack={() => {
                setAccountView("account");
                setAppSection(
                  authEntryContext === "community"
                    ? "community"
                    : authReturnSection,
                );
              }}
              onEmail={() => setAccountView("auth")}
              onUnavailableProvider={() => showToast(t('app.error.providerUnavailable'))}
            />
          </div>
        );
      if (accountView === "creator")
        return (
          <div className="min-h-screen bg-[#f7f8fc]">
            <CreatorCenterScreen
              posts={myCommunityPosts}
              comments={postComments}
              savedInspirations={savedTravelInspirations}
              onBack={() => setAccountView("account")}
              onOpenPost={openSourceCommunityPost}
              onCreatePost={openCommunityComposer}
            />
            <AppBottomNav
              active="profile"
              onChange={(section) => {
                setAccountView("account");
                setAppSection(section);
                if (section === "community") setViewMode("community");
                if (section === "trips") setViewMode("bookshelf");
              }}
              onPlus={() => setIsGlobalActionOpen(true)}
            />
          </div>
        );
      if (accountView === "auth")
        return (
          <div className="min-h-screen bg-[#f7f8fc]">
            <OwnershipDebugPanel
              authStatus={authStatus}
              authUserId={authUser?.id}
              anonymousUserId={anonymousUserId}
              currentUserId={currentUserId}
              saveDebug={ownershipSaveDebug}
              pipelineDebug={savePipelineDebug}
              migrationDebug={ownershipMigrationDebug}
            />
            <AuthScreen
              onBack={() => setAccountView("landing")}
              onSuccess={handleAuthSuccess}
              unavailable={!supabaseConfigured}
            />
          </div>
        );
      if (authStatus === "authenticated")
        return (
          <div className="min-h-screen bg-[#f7f8fc]">
            <OwnershipDebugPanel
              authStatus={authStatus}
              authUserId={authUser?.id}
              anonymousUserId={anonymousUserId}
              currentUserId={currentUserId}
              saveDebug={ownershipSaveDebug}
              pipelineDebug={savePipelineDebug}
              migrationDebug={ownershipMigrationDebug}
            />
            <AccountScreen
              authStatus={authStatus}
              profile={authProfile}
              email={authUser?.email}
              authAvailable={supabaseConfigured}
              onSignIn={() => {
                setAuthEntryContext("account");
                setAccountView("landing");
              }}
              onSignOut={handleAuthSignOut}
              onSaveProfile={handleProfileSave}
              myPosts={myCommunityPosts}
              savedInspirations={savedTravelInspirations}
              completedTripCount={countFinishedTrips(tripHistory, drafts)}
              onTogglePostVisibility={handleTogglePostVisibility}
              onDeletePost={handleDeleteCommunityPost}
              onCreatePost={openCommunityComposer}
              onOpenPost={openSourceCommunityPost}
              saverCounts={saverCountsByPost(savedTravelInspirations)}
              commentCounts={commentCounts(postComments)}
              likeCounts={likeCountsFromDevice(loadLikedPosts())}
              collectionsPanel={
                <SavedCollectionsPanel
                  collections={savedCollections}
                  places={savedTravelInspirations}
                  membership={collectionMembership}
                  origin={typeof window !== "undefined" ? window.location.origin : ""}
                  onCreate={handleCreateCollection}
                  onPublish={handlePublishCollection}
                  onUnpublish={handleUnpublishCollection}
                  onChangeMembership={handleChangeCollectionMembership}
                  /*
                    Opens the destination this place belongs to, which is the
                    screen that already knows how to show a saved place. A
                    second detail view would be a second place deciding what a
                    saved place looks like.
                  */
                  onOpenPlace={(place) => setSelectedSavedDestination({
                    country: place.country,
                    city: place.city,
                  })}
                />
              }
              friendsPanel={
                <FriendsPanel
                  myEmail={authUser?.email}
                  /*
                    A friendship this device cannot put a name to is still a
                    friendship.

                    「沒動」 — both of these dropped any row whose person was
                    missing from `friendPeople`, so a profile that failed to
                    resolve took the whole relationship off the screen: no
                    pending request, no friend, no count, and nothing saying
                    why. The row existed in the database the entire time.

                    `personOrStranger` names them 旅人 instead. A placeholder
                    name is a small wrong; a relationship that renders as
                    nothing is somebody pressing ✓ into a void.
                  */
                  friends={friendIdsFor(friendships, authUser?.id)
                    .map((id) => personOrStranger(friendPeople[id], id))}
                  pending={friendships
                    .filter((row) => row.status === 'pending')
                    .map((row) => {
                      const otherId = row.requesterId === authUser?.id ? row.addresseeId : row.requesterId;
                      return {
                        person: personOrStranger(friendPeople[otherId], otherId),
                        direction: (row.addresseeId === authUser?.id ? 'incoming' : 'outgoing') as
                          'incoming' | 'outgoing',
                      };
                    })}
                  suggestions={companionSuggestions(companionSeats, {
                    me: authUser?.id,
                    friendIds: friendIdsFor(friendships, authUser?.id),
                    friendships,
                  })}
                  onLookup={async (email) => {
                    const result = await findPersonByEmail(email);
                    if (result.status === 'ok') return { person: result.data };
                    /*
                      A missing table is reported as a missing table. Calling it
                      「查無此人」 would send him to check his friend's spelling
                      for a problem that is not his.
                    */
                    return { problem: result.status === 'setup_required' ? 'setup' as const : 'error' as const };
                  }}
                  /*
                    What came back is read, not discarded.

                    「沒動」 — these three awaited a result and threw it away, so
                    a refused write and a successful one looked identical: the
                    list reloaded, showed the same thing, and said nothing.
                  */
                  onRequest={async (person) => {
                    const result = await requestFriend(person.id);
                    if (result.status !== 'ok') {
                      showToast(friendProblem(result), 'error');
                      return;
                    }
                    setFriendPeople((current) => ({ ...current, [person.id]: person }));
                    await reloadFriendships();
                  }}
                  onAccept={async (person) => {
                    const result = await acceptFriend(person.id);
                    if (result.status !== 'ok') showToast(friendProblem(result), 'error');
                    await reloadFriendships();
                  }}
                  onRemove={async (person) => {
                    const result = await removeFriend(person.id);
                    if (result.status !== 'ok') showToast(friendProblem(result), 'error');
                    await reloadFriendships();
                  }}
                  /*
                    「然後點擊這個對象，應該要可以看到他跟我一起的旅行」.

                    Read off the trips this device already holds — both the
                    ones still being planned and the ones finished — because
                    membership is on the trip and a second list of 「who I have
                    travelled with」 would be a second answer to one question.
                  */
                  tripsWith={(person) =>
                    tripsWithFriend([...drafts, ...tripHistory] as never, person.id)}
                  onOpenProfile={(person) => setProfileFriend(person)}
                />
              }
              trips={tripHistory.map((trip) => ({
                id: trip.id,
                name: trip.name,
                destination: trip.destination,
                startDate: trip.startDate,
                endDate: trip.endDate,
                coverImage: trip.travelBook?.coverPhoto,
              }))}
              onOpenTrip={(tripId) => {
                const trip = tripHistory.find((item) => item.id === tripId);
                if (trip) handleOpenCompletedTrip(trip);
              }}
              onOpenCreatorCenter={() => setAccountView("creator")}
            />
            <AppBottomNav
              active="profile"
              onChange={(section) => {
                setAppSection(section);
                if (section === "community") setViewMode("community");
                if (section === "trips") setViewMode("bookshelf");
              }}
              onPlus={() => setIsGlobalActionOpen(true)}
            />
          </div>
        );
      return (
        <div className="min-h-screen bg-[#f7f8fc]">
          <OwnershipDebugPanel
            authStatus={authStatus}
            authUserId={authUser?.id}
            anonymousUserId={anonymousUserId}
            currentUserId={currentUserId}
            saveDebug={ownershipSaveDebug}
            pipelineDebug={savePipelineDebug}
            migrationDebug={ownershipMigrationDebug}
          />
          <AuthLandingScreen
            onBack={() => {
              setAccountView("account");
              setAppSection(authReturnSection);
            }}
            onEmail={() => setAccountView("auth")}
            onUnavailableProvider={() => showToast(t('app.error.providerUnavailable'))}
          />
        </div>
      );
    }
    if (communityView === "create")
      return (
        <CreateCommunityPostScreen
          userId={userId}
          profile={{
            ...userProfile,
            id: currentUserId,
            name: authProfile?.displayName || userProfile.name,
            avatar: authProfile?.avatarUrl || userProfile.avatar,
          }}
          onBack={() => setCommunityView("home")}
          onSave={saveCommunityPost}
          onPublish={publishCommunityPost}
        />
      );
    if (communityView === "detail" && selectedCommunityPost)
      return (
        <CommunityPostDetail
          post={selectedCommunityPost}
          currentUserId={userId}
          savedTravelInspirations={savedTravelInspirations}
          onResetPersonalSaves={resetCommunityPersonalSaves}
          comments={commentsForPost(postComments, selectedCommunityPost.id)}
          onAddComment={(content) => handleAddComment(selectedCommunityPost.id, content)}
          onDeleteComment={handleDeleteComment}
          saverCount={countSaversForPost(savedTravelInspirations, selectedCommunityPost.id)}
          fallbackImage="https://images.unsplash.com/photo-1500534623283-312aade485b7?auto=format&fit=crop&w=900&q=85"
          onSaveSlices={saveCommunitySlices}
          onBack={() => {
            setSelectedCommunityPostId(null);
            setCommunityView("home");
          }}
        />
      );
    return (
      <>
        <CommunityHome
          activeSection={appSection}
          posts={communityPosts}
          onOpenPost={(postId) => {
            if (!communityPosts.some((post) => post.id === postId)) return;
            setSelectedCommunityPostId(postId);
            setCommunityView("detail");
          }}
          onCreatePost={openCommunityComposer}
          commentCounts={commentCounts(postComments)}
          /*
            追蹤, now that the friendships table exists. Undefined when nobody
            is signed in: there is no such question to ask.
          */
          friendIds={authUser?.id ? friendIdsFor(friendships, authUser.id) : undefined}
          onSectionChange={(section) => {
            if (section === "profile" && authStatus !== "authenticated") {
              setAuthEntryContext("account");
              setAuthReturnSection(appSection);
              setAccountView("landing");
              setAppSection("profile");
              return;
            }
            setAppSection(section);
            if (section === "trips") setViewMode("bookshelf");
          }}
          onPlus={() => setIsGlobalActionOpen(true)}
        />
        {isJoinTripOpen && (
          <JoinTripByLinkSheet
            onClose={() => setIsJoinTripOpen(false)}
            onToken={(token) => {
              // Navigating rather than claiming here on purpose: the invite
              // sheet mounted beside App already does the whole job — peek,
              // sign in if needed, claim, reload. A second implementation
              // would be the one that goes stale.
              window.location.href = inviteLinkFor(token, window.location.origin);
            }}
          />
        )}
        {isGlobalActionOpen && (
          <GlobalActionSheet
            context={appSection === "community" ? "community" : "travel"}
            onClose={() => setIsGlobalActionOpen(false)}
            onImportScreenshots={() => {
              setIsGlobalActionOpen(false);
              setIsScreenshotIntakeOpen(true);
            }}
            onJoinTrip={() => {
              setIsGlobalActionOpen(false);
              setIsJoinTripOpen(true);
            }}
            onCreatePost={openCommunityComposer}
            onCreateTrip={() => {
              setIsGlobalActionOpen(false);
              setAppSection("trips");
              handleCreateNewTrip();
            }}
            onOpenBookshelf={() => {
              setIsGlobalActionOpen(false);
              setAppSection("trips");
              setViewMode("bookshelf");
            }}
            onAddItineraryItem={activeDraftId ? openQuickItineraryAdd : undefined}
            onAiImport={() => {
              setIsGlobalActionOpen(false);
              setAppSection("trips");
              setIsBookingImportOpen(true);
            }}
            onAddExpense={() => {
              setIsGlobalActionOpen(false);
              setAppSection("trips");
              setViewMode("trip");
              setExpenseFormPhase(phaseForNewExpense());
              setIsFormOpen(true);
            }}
          />
        )}
      </>
    );
  }

  /*
    One definition, rendered into each branch that can open it.

    The tile lives on the home screen and in the global action sheet, and this
    component returns early for each — so a sheet mounted only at the bottom
    would open on some screens and silently do nothing on others. That is the
    shape of the dead tile this change exists to fix.
  */
  /*
    One element, rendered at both of App's trip render sites.

    tests/transportLegRuntime.test.tsx records StayUploadCard shipping beside
    the wrong one of the two and being invisible. Defining it once means the
    next person cannot mount it in only one place.
  */
  /*
    The form's answers, said back to the planner.

    「前面表單填好的資訊可以儲存帶入到這邊」. Built once here so both of
    TripPlanOverview's mount sites get the same sentence — the alternative is
    one screen knowing the traveller has a car and the other not.
  */
  const travellerBrief = travellerBriefText({ brief: planBrief, rentals: carRentals });
  const planBriefChips = briefChips({ brief: planBrief, rentals: carRentals });
  const planPromptQuestions = promptQuestions({ brief: planBrief, rentals: carRentals });

  /*
    One hire, from wherever it arrived.

    The same write the 租車資訊 card does, named so the screenshot entry in the
    planning card cannot drift into a second way of adding a car — which is
    how one of them ends up skipping the toast, or the state, or both.
  */
  /*
    A ticket that belongs to a journey nobody has created yet.

    「跳出問用戶是否建立新旅行 或是要捨棄這個紀錄」. Routed through the same
    `importedTrip` path a booking import uses, so the dates and destination
    land on the ordinary setup form where a misread is corrected on a screen
    — rather than being saved here and found weeks later on a trip the
    traveller believes they typed.
  */
  /**
   * The imported flights and stays, shaped for a brand-new draft.
   *
   * Returns {} when nothing was imported, so the spread is a no-op on a trip
   * typed by hand rather than a set of empty fields overwriting defaults.
   */
  const importedBookingsForDraft = (): Partial<TripDraft> => {
    if (!importedBookings) return {};

    const anchors = flightAnchorsFromParsed(
      importedBookings.flights,
      () => generateId(),
    );
    const arrivals = flightArrivals(anchors);
    const stayItems = importedBookings.stays.flatMap(stay =>
      stayToItineraryItems(stay, () => generateId(), arrivals) as ItineraryItem[]);

    return {
      ...(anchors.length > 0 ? {
        flightAnchors: anchors,
        // Both legs read means a return trip; one leg leaves it one-way,
        // which is what the form would have shown for the same anchors.
        flightMode: flightModeFromAnchors(anchors),
      } : {}),
      ...(stayItems.length > 0 ? { itinerary: stayItems } : {}),
    };
  };

  const startTripFromScreenshotFlights = (flights: ParsedFlight[]) => {
    setImportedTrip(tripFromBookings({ flights, stays: [] }));
    handleCreateNewTrip();
  };

  const addRentalFromScreenshot = (rental: ParsedRental) => {
    setCarRentals(current => [...current, rental]);
    showToast(t('app.toast.rentalAdded', { company: rental.company }));
  };

  /*
    Car rental and the flight forms, shown when the trip says it needs them.

    「租車與航班資訊 應該是用戶在建立旅程時有點選才需要出現」. One home each: both
    render in two places in this file, and a gate written at each call site is
    how one of them ends up with the older rule.

    Not drawn at all when the trip did not ask for them, and still not deleted.
    「我在自己國家旅行 沒有勾選航班 那就不用出現」, 「租車也是」 — the collapsed
    還是要填… row each section used to leave behind is gone; what this trip left
    out is reachable through one 新增資訊 entry instead. 松山→澎湖 is a domestic
    flight and somebody who picked 火車 in March can book a plane in April, so
    `OptionalPlanSections` holds them rather than an `if` deleting them.
  */
  const rentalUpload = (
    <RentalUploadCard
      rentals={carRentals}
      onAdd={addRentalFromScreenshot}
      onRemove={index => setCarRentals(current => current.filter((_, at) => at !== index))}
    />
  );
  const rentalExpected = sectionIsExpected('rental', tripTransport) || carRentals.length > 0;
  const rentalCard = rentalExpected ? rentalUpload : null;

  const flightAnchorsForm = (
    <FlightAnchorsForm
      anchors={flightAnchors}
      onChange={setFlightAnchors}
      destination={tripDestination}
      startDate={tripStartDate}
      endDate={tripEndDate}
      flightMode={flightMode}
      onFlightModeChange={setFlightMode}
    />
  );
  /*
    「國內旅遊又出現了飛機」. The `|| flightAnchors.length > 0` that used to sit
    here is inside the rule now: entered data outranking a guess is part of the
    answer, not a correction applied at one of the two call sites that asked.
  */
  const flightsExpected = sectionIsExpected('flights', tripTransport, { tripScope, flightAnchors });
  const flightAnchorsSection = flightsExpected ? flightAnchorsForm : null;

  /*
    Whatever this trip left out, offered once instead of advertised twice.

    Rendered where the sections themselves would be, so the forms appear in
    their own place when the traveller asks for one. Nothing is stored: see
    `OptionalPlanSections` for why a per-trip hidden flag was the wrong half of
    the Founder's two options.
  */
  const optionalPlanSections = (
    <OptionalPlanSections
      sections={[
        ...(flightsExpected ? [] : [{ key: 'flights', label: t('plan.section.flights'), node: flightAnchorsForm }]),
        ...(rentalExpected ? [] : [{ key: 'rental', label: t('plan.section.rental'), node: rentalUpload }]),
      ]}
    />
  );

  const planBriefScreen = isPlanBriefOpen ? (
    <TripPlanBriefScreen
      initialDestination={pendingTripDestination?.city || ""}
      onClose={() => setIsPlanBriefOpen(false)}
      /*
        「P0 — AI 生成沒有產生日程」. The brief was stored and nothing was planned;
        the plan is built here, from the same service the planner panel uses,
        and nothing is written until the traveller accepts it.
      */
      onPreview={async (brief) => {
        const setup = briefToTripSetup(brief);
        const planned = await generateTripInspirationProposal(
          buildTripPlanningInput(
            { destination: setup.destination, startDate: setup.startDate, endDate: setup.endDate },
            [],
            travellerBriefText({ brief }),
            [],
          ),
        );

        /*
          Resolved and routed before the preview, not after the 建立.

          `optimiseTripRoute` clusters by area, assigns areas to days and keeps
          meals in their windows — and it was wired to 「重排行程」, a button
          somebody has to notice is needed. Most people will not press it; they
          will look at a day that criss-crosses the city and conclude this app
          plans badly.

          The places are looked up first because the router needs coordinates
          to do anything at all, and the whole thing happens before the
          traveller sees the plan: optimising after they accept would mean the
          preview said one thing and the trip says another.
        */
        const { proposal: located } = await enrichProposalPlaces(planned, {
          destination: setup.destination,
          destinationCountry: brief.destination,
        }).catch(() => ({ proposal: planned }));

        return routeOptimisedProposal(located, {
          country: brief.destination,
          dayStart: brief.dayStartTime,
          categoryOf: categoryOfItineraryItem,
        }).proposal;
      }}
      onGenerate={handleGenerateFromBrief}
      onUploadBookings={() => { setIsPlanBriefOpen(false); setIsBookingImportOpen(true); }}
    />
  ) : null;

  const bookingImportSheet = isBookingImportOpen ? (
    <BookingImportSheet
      onCancel={() => setIsBookingImportOpen(false)}
      onManual={() => {
        setIsBookingImportOpen(false);
        setImportedTrip(null);
        setImportedBookings(null);
        handleCreateNewTrip();
      }}
      onCreate={(trip, readout) => {
        setIsBookingImportOpen(false);
        // Carried into the ordinary setup form, not saved here: the traveller
        // confirms a misread date on a screen, rather than finding it weeks
        // later on a trip they believe they typed.
        setImportedTrip(trip);
        // And the bookings themselves, which used to stop here.
        setImportedBookings(readout);
        handleCreateNewTrip();
      }}
    />
  ) : null;

  if (viewMode === "tripSetup") {
    return (
      <CreateEditTripScreen
        mode={tripSetupMode}
        initialDestination={
          tripSetupMode === "create"
            ? importedTrip?.destination || pendingTripDestination?.city || ""
            : tripDestination
        }
        initialStartDate={
          tripSetupMode === "create" ? importedTrip?.startDate || "" : tripStartDate
        }
        initialEndDate={
          tripSetupMode === "create" ? importedTrip?.endDate || "" : tripEndDate
        }
        initialCurrency={tripSetupMode === "create" ? undefined : tripCurrency}
        initialBudget={tripSetupMode === "create" ? undefined : tripBudget}
        initialCompanions={tripSetupMode === "create" ? [] : companions}
        friends={friends}
        residenceCountryCode={userProfile.residenceCountryCode}
        initialTravelCountry={
          tripSetupMode === "create"
            ? pendingTripDestination?.country
            : tripCountry(travelCountry, flightAnchors)
        }
        initialTripScope={tripSetupMode === "create" ? undefined : tripScope}
        /*
          The passport card, with the one claim the mockup made that we refuse
          to make.

          The expiry date now exists — `PassportProfile.expiresOn`, typed by
          the traveller, optional, device-local — so the card can state it.
          What it still never does is assert 「有效」. Validity beyond the stay
          is the destination's rule, not a six-month constant, and a green
          tick computed from a constant is wrong at a real counter. Absent
          stays an invitation to go and look.
        */
        passportLabel={resolvedPassportLabel}
        passportExpiry={resolvedPassportExpiry}
        passportExpiryState={resolvedPassportExpiryState}
        onOpenPassport={() => setIsTravelIdentityOpen(true)}
        onBack={() =>
          setViewMode(tripSetupMode === "create" ? "bookshelf" : "trip")
        }
        onSubmit={handleSubmitTripSetup}
      />
    );
  }

  if (appSection === "trips" && viewMode === "bookshelf") {
    return (
      <>
      <TravelHome
        onAiImport={() => {
          setAppSection("trips");
          setIsBookingImportOpen(true);
        }}
        onDeleteDraft={handleDeleteDraft}
        notices={disputeNotices}
        onOpenNotice={(notice) => {
          // The thread lives in the ledger, so the notice has to take the
          // reader there as well as open it — otherwise tapping dismisses the
          // one sign that anything was asked.
          //
          // Except a friend request, which is not in any ledger: forcing 旅行
          // first would land the reader on a trip and then move them again.
          // `openDisputeNotice` sends that one where it can be answered.
          if (notice.kind !== "friend_request") setAppSection("trips");
          openDisputeNotice(notice);
        }}
        activeSection="trips"
        identityDrifts={identityDrifts}
        onRestoreTripIdentity={handleRestoreTripIdentity}
        recoverable={recoverableTripList}
        onRecoverTrip={handleRecoverTrip}
        onDeclineRecovery={handleDeclineRecovery}
        cloudTripIds={cloudTripIds}
        signedIn={Boolean(authUser?.id)}
        authStatus={authStatus}
        authenticatedDisplayName={authProfile?.displayName}
        onSectionChange={(section) => {
          if (section === "profile" && authStatus !== "authenticated") {
            setAuthEntryContext("account");
            setAuthReturnSection("trips");
            setAccountView("landing");
            setAppSection("profile");
            return;
          }
          setAppSection(section);
          if (section === "community") setViewMode("community");
        }}
        onPlus={handleCreateNewTrip}
        drafts={drafts}
        tripHistory={tripHistory}
        activeDraftId={activeDraftId}
        savedTravelInspirations={savedTravelInspirations}
        communityPosts={communityPosts}
        onOpenSavedDestination={(country, city) =>
          setSelectedSavedDestination({ country, city })
        }
        onContinueDraft={handleOpenDraft}
        onContinueTrip={handleOpenCompletedTrip}
        onCreateNew={handleCreateNewTrip}
        onOpenPlanner={() => setIsPlanBriefOpen(true)}
      />
      {bookingImportSheet}
      {planBriefScreen}
      </>
    );
  }

  // 1. Bookshelf View
  if (viewMode === "bookshelf") {
    // Calculate display dates: Prefer explicit trip dates, fallback to expense range
    let displayStart = tripStartDate;
    let displayEnd = tripEndDate;

    if (!displayStart || !displayEnd) {
      const { start, end } = getExpenseDateRange(expenses);
      displayStart = start;
      displayEnd = end;
    }

    return (
      <div className="min-h-screen mx-auto bg-[#f7f9fd] flex flex-col relative w-full md:max-w-2xl transition-all duration-300 pb-24">
        {duplicatePromptOverlay}
        <main className="flex-1 overflow-y-auto">
          <TripSelectionScreen
            currentDraftExpenses={expenses}
            draftName={draftName}
            draftStartDate={displayStart}
            draftEndDate={displayEnd}
            currentLoadedTripId={currentLoadedTripId}
            activeDraftId={activeDraftId}
            forceDraftEmptyState={forceDraftEmptyState}
            currentCountry={travelCountry}
            currentDestination={tripDestination}
            userName={userProfile.name}
            tripHistory={tripHistory}
            drafts={drafts}
            onOpenDraft={handleOpenDraft}
            onOpenTrip={handleOpenCompletedTrip}
            onCreateNew={handleCreateNewTrip}
            onDeleteDraft={handleDeleteDraft}
            onRenameTrip={handleRenameFromBookshelf}
            onSmartScan={handleSmartScanBatch}
            onBatchAddShoppingItems={handleBatchAddShoppingItems}
            onShare={handleOpenShareModal}
          />
        </main>

        <AppBottomNav
          active="trips"
          onChange={(section) => {
            if (section === "profile" && authStatus !== "authenticated") {
              setAuthEntryContext("account");
              setAuthReturnSection("trips");
              setAccountView("landing");
              setAppSection("profile");
              return;
            }
            setAppSection(section);
            if (section === "community") setViewMode("community");
          }}
          onPlus={() => setIsGlobalActionOpen(true)}
        />

        {isJoinTripOpen && (
          <JoinTripByLinkSheet
            onClose={() => setIsJoinTripOpen(false)}
            onToken={(token) => {
              // Navigating rather than claiming here on purpose: the invite
              // sheet mounted beside App already does the whole job — peek,
              // sign in if needed, claim, reload. A second implementation
              // would be the one that goes stale.
              window.location.href = inviteLinkFor(token, window.location.origin);
            }}
          />
        )}
        {isGlobalActionOpen && (
          <GlobalActionSheet
            context="travel"
            onClose={() => setIsGlobalActionOpen(false)}
            onImportScreenshots={() => {
              setIsGlobalActionOpen(false);
              setIsScreenshotIntakeOpen(true);
            }}
            onJoinTrip={() => {
              setIsGlobalActionOpen(false);
              setIsJoinTripOpen(true);
            }}
            onCreatePost={openCommunityComposer}
            onCreateTrip={() => {
              setIsGlobalActionOpen(false);
              handleCreateNewTrip();
            }}
            onOpenBookshelf={() => {
              setIsGlobalActionOpen(false);
              setViewMode("bookshelf");
            }}
            onAddItineraryItem={activeDraftId ? openQuickItineraryAdd : undefined}
            onAiImport={() => {
              setIsGlobalActionOpen(false);
              setIsBookingImportOpen(true);
            }}
            onAddExpense={() => {
              setIsGlobalActionOpen(false);
              setViewMode("trip");
              setExpenseFormPhase(phaseForNewExpense());
              setIsFormOpen(true);
            }}
          />
        )}

        {/* Toast Notification (Global) */}
        {toast && (
          <div
            className={`fixed top-4 left-1/2 -translate-x-1/2 px-4 py-2 rounded-full shadow-lg z-[60] flex items-center gap-2 text-sm font-bold animate-fade-in-down ${
              toast.type === "error"
                ? "bg-red-500 text-white"
                : "bg-gray-800 text-white"
            }`}
          >
            {toast.type === "error" ? (
              <Trash2 size={16} className="text-white" />
            ) : (
              <CheckCircle size={16} className="text-emerald-400" />
            )}
            {toast.msg}
          </div>
        )}

        <QRShareModal
          isOpen={isShareModalOpen}
          onClose={() => setIsShareModalOpen(false)}
          currentTripName={
            draftName || (currentLoadedTripId ? t('app.label.pastTrip') : undefined)
          }
          onScanToken={handleScanInviteToken}
          onManageTravelers={() => setIsCompanionsOpen(true)}
          onOpenPublicShare={activeDraftId ? () => setIsTripShareOpen(true) : undefined}
        />
        {isTripShareOpen && activeTripForSharing && (
          <TripShareSheet
            trip={activeTripForSharing}
            itinerary={itinerary}
            origin={typeof window !== "undefined" ? window.location.origin : ""}
            onClose={() => setIsTripShareOpen(false)}
            onPublish={handlePublishTrip}
            onUnpublish={handleUnpublishTrip}
          />
        )}
      </div>
    );
  }

  // 1.1 Community View
  if (viewMode === "community") {
    return (
      <div className="min-h-screen mx-auto bg-gray-50 flex flex-col relative shadow-2xl border-x border-gray-100 w-full md:max-w-2xl lg:max-w-2xl transition-all duration-300 pb-24">
        <header data-safe-top style={{ ["--safe-top-base" as string]: "2rem" }} className="bg-white pb-4 px-6 sticky top-0 z-10 border-b border-gray-100">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setViewMode("bookshelf")}
              className="p-2 hover:bg-gray-100 rounded-full text-gray-500"
            >
              <ArrowLeft size={24} />
            </button>
            <h1 className="text-xl font-black text-brand-900">{t('app.screen.community')}</h1>
          </div>
        </header>
        <main className="flex-1 p-4 overflow-y-auto">
          <CommunityFeed
            trips={publicTrips}
            onClone={handleCloneTrip}
            onView={(trip) => showToast(t('app.toast.viewing', { name: trip.name }))}
          />
        </main>
        <ExploreBottomNav active="community" onChange={setViewMode} />
      </div>
    );
  }

  // 1.2 Marketplace View
  if (viewMode === "marketplace") {
    return (
      <div className="min-h-screen mx-auto bg-gray-50 flex flex-col relative shadow-2xl border-x border-gray-100 w-full md:max-w-2xl lg:max-w-2xl transition-all duration-300 pb-24">
        <header data-safe-top style={{ ["--safe-top-base" as string]: "2rem" }} className="bg-white pb-4 px-6 sticky top-0 z-10 border-b border-gray-100">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setViewMode("bookshelf")}
              className="p-2 hover:bg-gray-100 rounded-full text-gray-500"
            >
              <ArrowLeft size={24} />
            </button>
            <h1 className="text-xl font-black text-brand-900">{t('app.screen.localServices')}</h1>
          </div>
        </header>
        <main className="flex-1 p-4 overflow-y-auto">
          <Marketplace
            services={marketplaceServices}
            inboxMessages={inboxMessages}
            onBook={handleBookService}
            onAddService={handleAddMarketplaceService}
            helpRequest={helpRequest}
            onClearHelpRequest={() => setHelpRequest(null)}
            onPublishServiceRequest={handlePublishServiceRequest}
            destinationCountry={tripDestination}
            tripStartDate={tripStartDate}
            serviceRequests={serviceRequests}
            onDeleteServiceRequest={handleDeleteServiceRequest}
            onMarkMessageRead={(id) => {
              setInboxMessages((prev) =>
                prev.map((m) => (m.id === id ? { ...m, unread: false } : m)),
              );
            }}
          />
        </main>
        <ExploreBottomNav active="marketplace" onChange={setViewMode} />
      </div>
    );
  }

  // 1.3 Points View
  if (viewMode === "points") {
    return (
      <div className="min-h-screen mx-auto bg-gray-50 flex flex-col relative shadow-2xl border-x border-gray-100 w-full md:max-w-2xl lg:max-w-2xl transition-all duration-300 pb-24">
        <header data-safe-top style={{ ["--safe-top-base" as string]: "2rem" }} className="bg-white pb-4 px-6 sticky top-0 z-10 border-b border-gray-100">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setViewMode("bookshelf")}
              className="p-2 hover:bg-gray-100 rounded-full text-gray-500"
            >
              <ArrowLeft size={24} />
            </button>
            <h1 className="text-xl font-black text-brand-900">{t('app.screen.myPoints')}</h1>
          </div>
        </header>
        <main className="flex-1 p-4 overflow-y-auto">
          <PointsDashboard profile={userProfile} />
        </main>
        <ExploreBottomNav active="points" onChange={setViewMode} />
      </div>
    );
  }

  // 1.4 Map View
  if (viewMode === "map") {
    return (
      <div className="min-h-screen mx-auto bg-gray-50 flex flex-col relative shadow-2xl border-x border-gray-100 w-full md:max-w-2xl lg:max-w-2xl transition-all duration-300 pb-24">
        <header data-safe-top style={{ ["--safe-top-base" as string]: "2rem" }} className="bg-white pb-4 px-6 sticky top-0 z-10 border-b border-gray-100">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setViewMode("bookshelf")}
              className="p-2 hover:bg-gray-100 rounded-full text-gray-500"
            >
              <ArrowLeft size={24} />
            </button>
            <h1 className="text-xl font-black text-brand-900">{t('app.screen.mapExplore')}</h1>
          </div>
        </header>
        <main className="flex-1 overflow-hidden">
          <MapExplorer
            trips={publicTrips}
            onSelectTrip={(trip) => showToast(t('app.toast.viewing', { name: trip.name }))}
          />
        </main>
        <ExploreBottomNav active="map" onChange={setViewMode} />
      </div>
    );
  }

  // 2. Trip Detail View
  // Logic to show date in header
  let headerStart = tripStartDate;
  let headerEnd = tripEndDate;
  if (!headerStart || !headerEnd) {
    const { start, end } = getExpenseDateRange(expenses);
    headerStart = start;
    headerEnd = end;
  }
  const tripDateRangeDisplay = formatDateRange(headerStart, headerEnd);

  // Responsive Container Class
  // On Desktop: slightly wider (max-w-2xl) to allow side-by-side dashboard cards
  const containerClass =
    "min-h-screen mx-auto bg-gray-50 flex flex-col relative shadow-2xl border-x border-gray-100 w-full md:max-w-2xl lg:max-w-2xl transition-all duration-300";

  /*
    Every stage of an open trip gets the workspace, including the ones after it.

    「沒有下方的功能列」「我點進去這個帳本他會跳進去」 — 返程中 and 回顧紀錄 fell
    through to an older screen that has the phase tabs and no 總覽／規劃／記帳／
    更多, so a finished trip opened with a back arrow as the only way anywhere.
    Tapping 記帳 could not work: the control was not on the page.
  */
  if (
    currentPhase === "pre"
    || currentPhase === "during"
    || currentPhase === "post"
    || currentPhase === "summary"
  ) {
    const planningContent = (
      <div className="space-y-4 pb-4">
        <div className="px-1">
          <h2 className="text-xl font-black text-[#11183d]">
            {currentPhase === "pre" ? t('app.plan.heading.pre') : t('app.plan.heading.during')}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {t('app.plan.headingBlurb')}
          </p>
        </div>
        <ItineraryCalendar
          /*
            Opened on the map when that is the door the traveller used. The
            header's toggle owns it from then on; this only says which one it
            starts on.
          */
          initialMapMode={planningOnMap}
          viewerUserId={currentUserId}
          members={itineraryRoster}
          areas={tripAreas}
          savedPlaces={blockPlannerPlaces}
          /*
            The 🏷️ tag for an item on the plan, read off the saved place it
            came from. 「早上10點吃拉麵嗎？」 — an itinerary item does not store
            the tag and only this screen can see both lists.
          */
          categoryOf={categoryOfItineraryItem}
          onFillBlock={handleFillDayBlock}
          onFillBlockManually={handleFillDayBlockManually}
          /*
            「順序還是錯 第一個怎麼會是四點」 — the way back for a day arranged by
            hand before the time-aware insert existed.
          */
          onSortByTime={handleSortDayByTime}
          /*
            「要有『無』的選項」 — a block decided against, so the planner stops
            offering restaurants under a lunch already answered.
          */
          emptiedSlotIds={emptiedSlotIds}
          onToggleEmptied={(slotId) => setEmptiedSlotIds((current) => toggleEmptied(current, slotId))}
          items={itinerary}
          startDate={tripStartDate}
          endDate={tripEndDate}
          destination={tripDestination}
          /*
            A trip created from a boarding pass never ran destination
            detection, so `travelCountry` can be empty while the ticket says
            NRT. See `tripCountry`.
          */
          destinationCountry={tripCountry(
            tripDestinationDraft?.destinationCountry || travelCountry,
            flightAnchors,
          )}
          onReorder={handleReorderItinerary}
          onResequenceTimes={handleResequenceDayTimes}
          onRescheduleItem={handleRescheduleItem}
          onChangeDuration={handleChangeItemDuration}
          onApplyFixedAdjustment={handleApplyFixedAdjustment}
          onTogglePin={handleTogglePin}
          onUpdateItem={handleUpdateItineraryItem}
          onAdd={(date) => {
            setItineraryFormDate(date);
            setItineraryFormItem(null);
          }}
          onEdit={(item) => {
            setItineraryFormDate(undefined);
            setItineraryFormItem(item);
          }}
          onAddStay={scrollToStayCard}
          onDelete={handleDeleteItineraryItem}
          pendingSuggestions={pendingSuggestionCards}
          onAcceptSuggestion={handleAcceptSuggestion}
          onDismissSuggestion={handleDismissSuggestion}
        />
        {itineraryFormItem !== undefined && (
          <ItineraryItemForm
            viewerUserId={currentUserId}
            item={itineraryFormItem || undefined}
            initialDate={itineraryFormDate}
            startDate={tripStartDate}
            endDate={tripEndDate}
            destinationLatitude={tripDestinationCoordinates?.latitude}
            destinationLongitude={tripDestinationCoordinates?.longitude}
            destinationCountry={tripDestinationDraft?.destinationCountry}
            travelCountry={travelCountry}
            onSave={handleSaveItineraryItem}
            onCancel={() => setItineraryFormItem(undefined)}
          />
        )}
        {flightAnchorsSection}
        <StayUploadCard
          itinerary={itinerary}
          flightArrivals={flightArrivals(flightAnchors)}
          destinationCountry={tripInspirationContext.destinationCountry || travelCountry}
          onAddItems={handleAddStayItems}
          onRemoveItem={handleDeleteItineraryItem}
        />
        {rentalCard}
        {optionalPlanSections}
        <TripInspirationPlanner
          inspirations={savedTravelInspirations}
          communityPosts={communityPosts}
          trip={tripInspirationContext}
          /*
            Every country his own trips mention, so a save that landed somewhere
            else can be spotted. See `strandedSaves`.
          */
          knownCountries={[
            ...tripHistory.map((trip) => trip.destinationCountry || trip.travelCountry || ""),
            /*
              A trip being planned is a trip.

              「這些不是都有對應收藏的了嗎 幹嘛顯示」 — twenty 釜山 saves, every one
              correctly bound, listed as stranded because `tripHistory` holds
              only archived journeys. His 釜山 trip is a draft, so Korea was
              not a country he had ever planned for.
            */
            ...drafts.map((draft) => draft.destinationCountry || draft.travelCountry || ""),
          ].filter(Boolean)}
          selectedGroupIds={selectedInspirationGroupIds}
          onSelectionChange={setSelectedInspirationGroupIds}
          onExploreCommunity={() => {
            setAppSection("community");
            setViewMode("community");
          }}
          existingItinerary={itinerary}
          onAcceptProposal={handleAcceptAiProposal}
          onApplyAdjustment={handleApplyItineraryAdjustment}
          onProposeToItinerary={handleProposeSuggestions}
          onAddItineraryItems={handleAddStayItems}
          onSaveScreenshotPlaces={handleSaveScreenshotPlaces}
          onRemoveInspirations={handleRemoveInspirations}
          onResolveInspirationPlace={handleResolveInspirationPlace}
          onUnbindInspirationPlaces={handleUnbindInspirationPlaces}
          /*
            Offered only when nothing knows the country: not the destination,
            not the trip's name, and not the ticket. 「沒有的話 app 要問用戶是哪個
            國家」 — and the ticket is why this check lives here rather than in
            the planner, which cannot see the flight anchors.
          */
          onPickCountry={
            tripCountry(
              tripInspirationContext.destinationCountry || travelCountry,
              flightAnchors,
            )
              ? undefined
              : () => setIsCountryModalOpen(true)
          }
          onAddSavedPlace={handleAddSavedPlace}
          areas={tripAreas}
          onProposalAccepted={() => setWorkspaceSection("overview")}
          /*
            「好似沒有用」 — the suggestions were on the plan all along, under
            fifty saved places. The same destination the accept step uses.
          */
          onShowItinerary={() => setWorkspaceSection("overview")}
        />
        {/*
          Founder decision (Phase 1, Saved Inspiration -> Trip Planner):
          ItineraryPlanningAssistant is hidden on this planning screen so
          TripInspirationPlanner above is the only visible「AI 幫我排行程」entry.
          The component, the legacy SavedInspiration state, and handleApplyItineraryProposal
          are intentionally left in place untouched for a later ticket.
        */}
        {/*
          Founder UX decision: the 規劃 tab is planning only. PreTripChecklist is
          rendered entirely as expense shortcuts (every tile opens the expense
          form), so it belongs in the 記帳 flow and is not mounted here. The
          component and its other call site are untouched.

          The shopping list has now gone the same way. It shared its storage
          with the entry formalities, so this panel listed 簽證豁免 and
          Visit Japan Web beside 伴手禮 — and the overview already shows those
          as 入境規定 and 出發前待辦. The panel remains mounted in the 記帳
          flow, where buying something is the point.
        */}
      </div>
    );

    const walletExpensePhase: Phase | undefined =
      walletPhase === "pre"
        ? "pre"
        : walletPhase === "during"
          ? "during"
          : walletPhase === "return"
            ? "post"
            : undefined;
    const walletExpenses = walletExpensePhase
      ? ratedExpenses.filter((expense) => expense.phase === walletExpensePhase)
      : ratedExpenses;
    const recordsContent = (
      <div className="space-y-5 pb-4">
        <WalletPhaseSelector
          currentPhase={walletPhase}
          onChange={setWalletPhase}
        />
        {walletPhase === "pre" && (
          <WalletPreScreen
            currency={tripCurrency}
            budget={tripBudget}
            expenses={expenses}
            onEditBudget={handleEditTrip}
            onQuickAdd={() => handleQuickAdd(Category.OTHER)}
            onDeleteExpense={handleDeleteExpense}
            viewerMemberId={viewerMemberId}
            tripOwnerMemberId={activeOwnerMemberId}
            members={settlementMembers}
            onOpenDisputes={(expense) => setDisputeExpenseId(expense.id)}
            onEditExpense={handleEditExpense}
            taxRule={resolvedTaxRule}
          />
        )}
        {walletPhase === "return" && (
          <WalletReturnScreen
            refundableCustomCategories={refundableCustomCategories}
            expenses={expenses}
            shoppingList={shoppingList}
            taxRule={resolvedTaxRule}
            travelRules={travelRules}
            onSettleRefund={() => handleOpenRefundSettlement()}
            onToggleRefundedAtPurchase={handleToggleRefundedAtPurchase}
            onToggleRefundIneligible={handleToggleRefundIneligible}
            onRecordActualRefund={handleRecordActualRefund}
            onQuickAddCategory={handleQuickAdd}
            onAddShoppingItem={handleAddReturnShoppingItem}
            onRemoveShoppingItem={handleRemoveShoppingItem}
            onPurchaseShoppingItem={handlePurchaseShoppingItem}
            onDeleteExpense={handleDeleteExpense}
            viewerMemberId={viewerMemberId}
            tripOwnerMemberId={activeOwnerMemberId}
            members={settlementMembers}
            onOpenDisputes={(expense) => setDisputeExpenseId(expense.id)}
            onEditExpense={handleEditExpense}
          />
        )}
        {walletPhase !== "pre" && walletPhase !== "return" && (
          <>
            <Dashboard
              refundableCustomCategories={refundableCustomCategories}
              batches={settlementBatches}
              // Spending totals read the raw ledger: settling a debt must never
              // erase the spending record. `batches` drives the debt block only.
              expenses={
                walletPhase === "summary"
                  ? selectSpendingExpenses(expenses)
                  : selectSpendingExpenses(walletExpenses)
              }
              // Spending is read a phase at a time; a debt is not.
              allExpenses={selectSpendingExpenses(expenses)}
              companions={companions}
              members={buildTripMembers(
                activeDraftId || currentLoadedTripId || "active",
                settlementOwnerUserId,
                ownerDisplayName,
                companions,
                friends,
              )}
              onExport={handleExport}
              onAddCash={() => handleQuickAdd(Category.EXCHANGE)}
              onAddExpense={handleSaveExpense}
              onSettleRefund={() => handleOpenRefundSettlement()}
              onToggleRefundedAtPurchase={handleToggleRefundedAtPurchase}
            onToggleRefundIneligible={handleToggleRefundIneligible}
              onRecordActualRefund={handleRecordActualRefund}
              onOpenSettlement={handleOpenSettlement}
              viewerMemberId={viewerMemberId}
              // On 結算 the closing report below states the same total, card
              // liability and category split. Two cards with the same numbers
              // under different headings makes a reader check which to trust.
              settlementOnly={walletPhase === "summary"}
              currentPhase={walletExpensePhase || "summary"}
              taxRule={resolvedTaxRule}
              travelRules={travelRules}
              visaInfo={visaInfo}
            />
            {/* No running list of individual expenses on 結算. That tab answers
                "what did this trip come to and who owes whom"; the itemised
                ledger is what the other tabs are for, and repeating it here
                buried the totals. */}
            {walletPhase !== "summary" && (
              <>
              <DisputeNoticeBanner
                notices={disputeNotices}
                onOpen={openDisputeNotice}
                onDismiss={notice => dismissDisputeNotice(notice.id)}
              />
              <ExpenseList
                refundableCustomCategories={refundableCustomCategories}
                expenses={walletExpenses}
                onDelete={handleDeleteExpense}
                onEdit={handleEditExpense}
                taxRule={resolvedTaxRule}
                viewerMemberId={viewerMemberId}
                tripOwnerMemberId={activeOwnerMemberId}
                members={settlementMembers}
                onOpenDisputes={(expense) => setDisputeExpenseId(expense.id)}
              />
              </>
            )}
          </>
        )}
        {walletPhase === "summary" && (
          /* The trip's closing report belongs where the money is. It used to
             live only behind the overview's RECAP tab, so the ledger's own
             結算 tab stopped at the debts and never showed the trip's total. */
          <TripSummaryModal
            expenses={expenses}
            onArchive={handleArchiveTrip}
            taxRule={resolvedTaxRule}
            variant="embedded"
            initialTripName={currentTripName}
            allowArchive={!currentLoadedTripId}
            viewerMemberId={viewerMemberId}
            ownerMemberId={activeOwnerMemberId}
            members={settlementMembers}
            batches={settlementBatches}
            onOpenExpense={handleEditExpense}
          />
        )}
        {import.meta.env.DEV && (
          <DevViewerSwitcher
            roster={settlementMembers}
            viewerMemberId={viewerMemberId}
            resolvedMemberId={viewerResolution.memberId}
            resolvedReason={viewerResolution.reason}
            overrideMemberId={devViewerOverride}
            onOverride={setDevViewerOverride}
          />
        )}
        <ExpenseDisputeModal
          expense={expenses.find((e) => e.id === disputeExpenseId) || null}
          roster={settlementMembers}
          viewerMemberId={viewerMemberId}
          tripOwnerMemberId={activeOwnerMemberId}
          onClose={() => setDisputeExpenseId(null)}
          onRaise={(message) => {
            const target = expenses.find((e) => e.id === disputeExpenseId);
            if (target) handleRaiseDispute(target, message);
          }}
          onResolve={(disputeId, response) => {
            const target = expenses.find((e) => e.id === disputeExpenseId);
            if (target) handleResolveDispute(target, disputeId, response);
          }}
          onApprove={(disputeId, response) => {
            const target = expenses.find((e) => e.id === disputeExpenseId);
            if (target) handleApproveDisputeProposal(target, disputeId, response);
          }}
          onRevert={(disputeId) => {
            const target = expenses.find((e) => e.id === disputeExpenseId);
            if (target) handleRevertDisputeProposal(target, disputeId);
          }}
          onWithdraw={(disputeId) => {
            const target = expenses.find((e) => e.id === disputeExpenseId);
            if (target) handleWithdrawDispute(target, disputeId);
          }}
          onOpenExpense={(expense) => {
            setDisputeExpenseId(null);
            handleEditExpense(expense);
          }}
        />
        <ConfirmDialog
          request={confirmRequest}
          onCancel={() => setConfirmRequest(null)}
          onConfirm={() => {
            const pending = confirmRequest;
            // Close first: a second press finds nothing pending,
            // so an action can never run twice.
            setConfirmRequest(null);
            pending?.onConfirm?.();
          }}
        />
        <DeleteExpenseConfirmModal
          expense={pendingExpenseDeletion?.expense || null}
          adminCreatorName={pendingExpenseDeletion?.adminCreatorName}
          onCancel={() => setPendingExpenseDeletion(null)}
          onConfirm={handleConfirmExpenseDeletion}
        />
      </div>
    );

    return (
      <>
        {/*
          The ledger has its own return, and the duplicate prompt was not in it.

          「還是卡在這」 — 整理中 forever. The import asks about duplicates by
          awaiting a promise the prompt resolves, so a screen that never renders
          the prompt is a screen the import can never leave. It was mounted in
          the main return and the bookshelf's; this is where 批次匯入收據 is
          actually started from.
        */}
        {duplicatePromptOverlay}
        {debugPanelsEnabled() && (
          <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 font-mono text-[10px] text-slate-700">
            <div className="font-black">SETTLEMENT NAV DEBUG</div>
            <div>clickCount: {settlementNavDebug.clickCount}</div>
            <div>
              handlerEntered: {settlementNavDebug.handlerEntered ? "YES" : "NO"}
            </div>
            <div>tripId: {settlementTripId}</div>
            <div>
              activeTripId: {activeDraftId || currentLoadedTripId || "none"}
            </div>
            <div>currentTripView: {currentPhase}</div>
            <div>targetTripView: settlement</div>
            <div>
              settlementViewState: {isSettlementOpen ? "settlement" : "closed"}
            </div>
            <div>
              settlementComponentMounted: {isSettlementOpen ? "YES" : "NO"}
            </div>
            <div>
              lastNavigationError: {settlementNavDebug.lastNavigationError}
            </div>
          </div>
        )}
        <RefundSettlementModal
          isOpen={isRefundSettlementOpen}
          currency={
            travelRules?.taxRefund?.numericRule?.currency ||
            taxRule?.currency ||
            tripCurrency
          }
          estimatedRefund={refundSettlementEstimate}
          onClose={() => setIsRefundSettlementOpen(false)}
          onConfirm={handleConfirmRefundSettlement}
        />
        <TripWorkspaceShell
          tripName={currentTripName}
          dateRange={tripDateRangeDisplay}
          destination={tripDestination}
          destinationPlaceId={tripDestinationDraft?.destinationPlaceId}
          currentPhase={currentPhase}
          currentSection={workspaceSection}
          companionCount={companions.length}
          onBack={() => setViewMode("bookshelf")}
          onEdit={handleEditTrip}
          onDestination={() => setIsTravelIdentityOpen(true)}
          onTravelers={() => setIsCompanionsOpen(true)}
          onShare={handleOpenShareModal}
          onSectionChange={setWorkspaceSection}
          onQuickAdd={() => setIsGlobalActionOpen(true)}
          onOpenSos={() => setIsSosOpen(true)}
        >
          {/*
            Said where she is, not where she happens to end up.

            「這還是我的帳 Gina 依然收到」. Her device answers every ownership
            question as the trip owner, and the only notice for it lived inside
            the expense form — shown while adding a bill, by which point she is
            mid-task, and saying neither which cause it is nor what to do.

            Here it sits above every section of a shared trip, because the
            consequence is not limited to one screen: whose expense this is,
            who may edit it, and who the settlement says owes whom all read the
            same guessed answer.
          */}
          {identityNotice && (
            <div data-testid="viewer-identity-notice" className="mx-4 mt-3 rounded-2xl bg-amber-50 px-4 py-3">
              <p className="text-xs font-black text-amber-900">{t('app.auth.deviceIdentityUnknown')}</p>
              <p className="mt-1 text-[11px] leading-5 text-amber-800">{identityNotice.message}</p>
              <button
                type="button"
                data-testid="viewer-identity-action"
                onClick={() => {
                  // The same two doors the rest of the app uses: the roster
                  // for a seat nobody claimed, and the sign-in event that
                  // already exists so a prompt never has to invent its own.
                  if (identityNotice.problem === 'seat-unlinked') setIsCompanionsOpen(true);
                  else window.dispatchEvent(new Event(OPEN_SIGN_IN_EVENT));
                }}
                className="mt-2 min-h-10 rounded-xl bg-amber-600 px-3 text-xs font-black text-white"
              >
                {identityNotice.action}
              </button>
            </div>
          )}

          {workspaceSection === "overview" && currentPhase === "pre" && (
            <>
              <TripPlanOverview
                onManageMembers={() => setIsCompanionsOpen(true)}
                onRequestHumanHelp={handleRequestHumanHelp}
                onToggleTicketBought={handleToggleTicketBought}
                onApplyPlanOption={handleApplyItineraryProposal}
                originLatitude={tripDestinationCoordinates?.latitude}
                originLongitude={tripDestinationCoordinates?.longitude}
                tripEndDate={tripEndDate}
                onPlanOptionsShown={(requestId, options) => recordPlanBehaviour("options_shown", requestId, options)}
                onPlanRevisionRequested={(requestId, plan, feedback) => recordPlanBehaviour("revision_requested", requestId, [], plan, [], feedback)}
                onPlanOptionSelected={(requestId, option, shown) => recordPlanBehaviour("option_selected", requestId, shown, option)}
                onPlanOptionDismissed={(requestId, option, shown) => recordPlanBehaviour("option_dismissed", requestId, shown, option)}
                onPlanAddedToItinerary={(requestId, option, shown, itemIds) => recordPlanBehaviour("added_to_itinerary", requestId, shown, option, itemIds)}
                budgetBrief={budgetBrief}
                travellerBrief={travellerBrief}
                briefChips={planBriefChips}
                promptQuestions={planPromptQuestions}
                flightAnchors={flightAnchors}
                stays={planningStays}
                onAddAnchors={openAnchorCards}
                onAddRentalFromScreenshot={addRentalFromScreenshot}
                onSavePlacesFromScreenshot={handleSaveScreenshotPlaces}
                onAddStayItemsFromScreenshot={handleAddStayItems}
                onAddFlightAnchorsFromScreenshot={anchors => setFlightAnchors(current => dedupeFlightAnchors([...current, ...anchors]) || [])}
                onStartTripFromScreenshotFlights={startTripFromScreenshotFlights}
                screenshotFlightArrivals={flightArrivals(flightAnchors)}
                onPublishServiceRequest={handlePublishServiceRequest}
                expenses={expenses}
                shoppingList={shoppingList}
                itinerary={itinerary}
                companionCount={companions.length}
                dateRange={tripDateRangeDisplay}
                onContinuePlanning={() => setWorkspaceSection("planning")}
                onEnterTripMode={() => handleWorkspacePhaseChange("during")}
                onExploreInspiration={() => {
                  setAppSection("community");
                  setViewMode("community");
                }}
                destination={tripDestination}
                destinationCountry={
                  travelCountry ||
                  detectDestinationFromTripName(tripDestination)?.country
                }
                /*
                  Resolved at the point of use, never stored twice.
                
                  A trip that recorded its own scope keeps it; one that never did asks
                  the two countries, and 「unknown」 leaves the entry rules visible.
                  Hiding a border requirement on a guess is the one error here that a
                  traveller discovers at the border.
                */
                tripScope={resolvedTripScope}
                tripTransport={tripTransport}
                travelRules={travelRules}
                hasPassport={Boolean(resolvedPassportId)}
                passportLabel={resolvedPassportLabel}
                passportExpiry={resolvedPassportExpiry}
                passportExpiryState={resolvedPassportExpiryState}
                onResearchEntryRules={() =>
                  handleResearchTravelRules(resolvedPassportId)
                }
                onOpenIdentity={() => setIsTravelIdentityOpen(true)}
                passportCountryCode={resolvedPassport?.countryCode}
                onSelectPassportCountry={handleSelectPassportCountry}
                onChangeDestination={handleDestinationFieldChange}
                tripStartDate={tripStartDate}
                communityPosts={communityPosts.filter((post) => post.status === "published")}
                onOpenPost={openSourceCommunityPost}
                savedInspirations={savedTravelInspirations}
                onTogglePreparationItem={handleTogglePreparationItem}
                onAddPreparationItems={(items) =>
                  handleBatchAddShoppingItems(items, "draft")
                }
              />
            </>
          )}
          {workspaceSection === "overview"
            && (currentPhase === "post" || currentPhase === "summary") && (
            /*
              「總覽為何是空白的」. The overview was built for a trip that is coming
              or happening, and a finished trip never used to reach this screen —
              it had its own, with no navigation, which is why it was brought
              here. Arriving at a blank page is a worse answer than the one it
              replaced.

              What a finished trip is an overview of is what it cost. The
              closing report already exists and is already what the 結算 tab
              shows; it is the overview, for a trip that is over.
            */
            <div className="space-y-6">
              {/*
                「旅程結束後的總覽 是帳目的」.

                It was, and that was the whole of it: 旅程回顧 lived on the
                row of tiles that only a trip in progress draws, so the one
                screen written for looking back was unreachable from the only
                stage that is entirely about looking back.

                Above the report rather than beside it. What a finished trip
                was is the days and the places; what it cost is the detail
                underneath, and the report itself is untouched.
              */}
              <div data-testid="finished-trip-open-recap">
                <TripWays
                  onOpenPlanning={() => setWorkspaceSection("planning")}
                  onOpenMap={() => { setPlanningOnMap(true); setWorkspaceSection("planning"); }}
                  onOpenShoppingList={() => setShoppingSheetOpen(true)}
                  onOpenRecap={() => setRecapOpen(true)}
                />
              </div>
              {/*
                「點進去都直接是結算金額的頁面 我覺得不太 OK」.

                The balance decides, and it is read from the one module that
                also prints the 待補付 line inside the report. Asking the
                question again here is the shape that produced 「怎麼一直在修
                重複的問題」 — the landing and the number would disagree the day
                one of them rounded differently.
              */}
              <FinishedTripReport
                settled={tripIsSettled({
                  expenses,
                  viewerMemberId,
                  ownerMemberId: activeOwnerMemberId,
                  /*
                    The settlements already recorded. 「已經結算完了結果還有數字」
                    — without them this asks whether the trip ever owed
                    anything, not whether it still does, and the fold could
                    never open for a trip settled through the settlement flow.
                  */
                  members: settlementMembers,
                  batches: settlementBatches,
                })}
              >
                <TripSummaryModal
                  expenses={expenses}
                  onArchive={handleArchiveTrip}
                  taxRule={resolvedTaxRule}
                  variant="embedded"
                  initialTripName={currentTripName}
                  allowArchive={!currentLoadedTripId}
                  viewerMemberId={viewerMemberId}
                  ownerMemberId={activeOwnerMemberId}
                  members={settlementMembers}
                  batches={settlementBatches}
                  onOpenExpense={handleEditExpense}
                />
              </FinishedTripReport>
            </div>
          )}
          {workspaceSection === "overview" && currentPhase === "during" && (
            <TripLiveOverview
              expenses={expenses}
              itinerary={itinerary}
              /*
                Whose money the day's total is about. 「我今天只有花 998」 — the
                card was adding up whole bills, including the half his
                companion carries.
              */
              viewerMemberId={viewerMemberId}
              members={settlementMembers}
              startDate={tripStartDate}
              endDate={tripEndDate}
              destination={tripDestination}
              destinationCoordinates={tripDestinationCoordinates}
              destinationCountry={
                tripDestinationDraft?.destinationCountry || travelCountry
              }
              onQuickAdd={handleWorkspaceQuickAdd}
              onOpenPlanning={() => setWorkspaceSection("planning")}
              onOpenRecords={() => setWorkspaceSection("records")}
              /*
                「拿掉這個」 — 旅伴 and 更多 are gone from this row. Both are
                already reachable from the bar at the bottom of every screen,
                and a second door to the same room is the duplication this
                overview was just cleaned of once already.

                Removed by not passing the handlers: the row draws what it is
                given, so there is one rule for 「is this tile here」 rather
                than a list of exceptions inside it.
              */
              onOpenMap={() => { setPlanningOnMap(true); setWorkspaceSection("planning"); }}
              onOpenShoppingList={() => setShoppingSheetOpen(true)}
              onOpenRecap={() => setRecapOpen(true)}
            />
          )}
          {workspaceSection === "overview" && currentPhase === "during" && (
            /* The entry rules, cautions and local know-how do not stop being
               useful on the day you land — the arrival card is needed then more
               than ever. Now that the overview picks its stage from the dates,
               leaving them on the pre-trip screen alone would hide them exactly
               when they matter. */
            <TripPlanOverview
              onManageMembers={() => setIsCompanionsOpen(true)}
              onRequestHumanHelp={handleRequestHumanHelp}
              /*
                Tickable here too. The preparation panel now stays while it
                still has unfinished items, and a checklist you can read but
                not tick is the half that made it useless at 01:27.
              */
              onToggleTicketBought={handleToggleTicketBought}
              onApplyPlanOption={handleApplyItineraryProposal}
              originLatitude={tripDestinationCoordinates?.latitude}
              originLongitude={tripDestinationCoordinates?.longitude}
              tripEndDate={tripEndDate}
              onPlanOptionsShown={(requestId, options) => recordPlanBehaviour("options_shown", requestId, options)}
                onPlanRevisionRequested={(requestId, plan, feedback) => recordPlanBehaviour("revision_requested", requestId, [], plan, [], feedback)}
              onPlanOptionSelected={(requestId, option, shown) => recordPlanBehaviour("option_selected", requestId, shown, option)}
              onPlanOptionDismissed={(requestId, option, shown) => recordPlanBehaviour("option_dismissed", requestId, shown, option)}
              onPlanAddedToItinerary={(requestId, option, shown, itemIds) => recordPlanBehaviour("added_to_itinerary", requestId, shown, option, itemIds)}
              budgetBrief={budgetBrief}
              travellerBrief={travellerBrief}
              briefChips={planBriefChips}
              promptQuestions={planPromptQuestions}
              flightAnchors={flightAnchors}
              stays={planningStays}
              onAddAnchors={openAnchorCards}
              onAddRentalFromScreenshot={addRentalFromScreenshot}
              onSavePlacesFromScreenshot={handleSaveScreenshotPlaces}
              onAddStayItemsFromScreenshot={handleAddStayItems}
              onAddFlightAnchorsFromScreenshot={anchors => setFlightAnchors(current => dedupeFlightAnchors([...current, ...anchors]) || [])}
              onStartTripFromScreenshotFlights={startTripFromScreenshotFlights}
              screenshotFlightArrivals={flightArrivals(flightAnchors)}
              onPublishServiceRequest={handlePublishServiceRequest}
              variant="reference"
              expenses={expenses}
              shoppingList={shoppingList}
              itinerary={itinerary}
              companionCount={companions.length}
              dateRange={tripDateRangeDisplay}
              onContinuePlanning={() => setWorkspaceSection("planning")}
              onEnterTripMode={() => handleWorkspacePhaseChange("during")}
              onExploreInspiration={() => {
                setAppSection("community");
                setViewMode("community");
              }}
              destination={tripDestination}
              destinationCountry={
                travelCountry ||
                detectDestinationFromTripName(tripDestination)?.country
              }
              tripScope={resolvedTripScope}
              tripTransport={tripTransport}
              travelRules={travelRules}
              hasPassport={Boolean(resolvedPassportId)}
              passportLabel={resolvedPassportLabel}
              passportExpiry={resolvedPassportExpiry}
              passportExpiryState={resolvedPassportExpiryState}
              onResearchEntryRules={() =>
                handleResearchTravelRules(resolvedPassportId)
              }
              onOpenIdentity={() => setIsTravelIdentityOpen(true)}
              passportCountryCode={resolvedPassport?.countryCode}
              onSelectPassportCountry={handleSelectPassportCountry}
              onChangeDestination={handleDestinationFieldChange}
              tripStartDate={tripStartDate}
              communityPosts={communityPosts.filter((post) => post.status === "published")}
              onOpenPost={openSourceCommunityPost}
              savedInspirations={savedTravelInspirations}
              onTogglePreparationItem={handleTogglePreparationItem}
              onAddPreparationItems={(items) =>
                handleBatchAddShoppingItems(items, "draft")
              }
            />
          )}
          {workspaceSection === "planning" && planningContent}
          {workspaceSection === "records" && recordsContent}

          {isFormOpen && (
            <ExpenseForm
              currentPhase={expenseFormPhase || currentPhase}
              customCategories={customCategories}
              refundableCustomCategories={refundableCustomCategories}
              onDecideCustomCategory={decideCustomCategoryRefundable}
              onAddCustomCategory={handleAddCustomCategory}
              onRemoveCustomCategory={handleRemoveCustomCategory}
              existingExpenses={expenses}
              companions={companions}
              ownerMemberId={activeOwnerMemberId}
              ownerName={ownerDisplayName}
              viewerMemberId={viewerMemberId}
              viewerIdentified={viewerResolution.isResolved}
              proposalMode={isProposalMode}
              initialCategory={initialFormCategory}
              initialDescription={initialFormDescription}
              initialAmount={initialFormAmount}
              initialCurrency={initialFormCurrency}
              linkedItemId={formLinkedItemId}
              initialData={editingExpense}
              taxRule={resolvedTaxRule}
              travelRules={travelRules}
              onSubmit={handleSaveExpense}
              onClose={handleCloseForm}
              onRequestDelete={handleRequestDeleteFromForm}
              onManageMembers={() => setIsCompanionsOpen(true)}
            />
          )}
          {isCompanionsOpen && (
            <CompanionsModal
              companions={companions}
              ownerName={ownerDisplayName}
              friends={friends}
              onAdd={handleAddCompanion}
              onAddFriendToTrip={handleAddFriendToTrip}
              onRemove={handleRemoveCompanion}
              onClose={() => { setInviteLink(null); setIsCompanionsOpen(false); }}
              onInvite={handleInviteCompanion}
              invitingId={invitingId}
              inviteLink={inviteLink}
              onDismissInviteLink={() => setInviteLink(null)}
            />
          )}
          {isCountryModalOpen && (
            <CountrySettingsModal
              initialCountry={travelCountry}
              onSave={handleSaveCountry}
              onClose={() => setIsCountryModalOpen(false)}
              isLoading={isFetchingTaxRule}
            />
          )}
          {isTravelIdentityOpen && (
            <TravelIdentityModal
              tripId={activeDraftId || currentLoadedTripId}
              // The stored destination is often the whole trip title, because
              // creating a trip copies the name into it. 「釜山五日遊」 is a
              // title, not a place; show the place it names.
              destination={
                destinationLabel(
                  detectDestinationFromTripName(tripDestination) || {
                    country: tripDestination,
                  },
                ) || tripDestination
              }
              // Country falls back to the trip's own country: a destination
              // read from the title has no place record behind it, and the
              // entry rules are looked up by country, so it must not be blank.
              destinationCountry={
                tripDestinationDraft?.destinationCountry ||
                travelCountry ||
                detectDestinationFromTripName(tripDestination)?.country
              }
              startDate={tripStartDate}
              endDate={tripEndDate}
              passports={profilePassports}
              defaultPassportId={userProfile.defaultPassportId}
              selectedPassportId={selectedPassportId}
              travelRules={travelRules}
              onResearchTravelRules={handleResearchTravelRules}
              onSave={handleSaveTravelIdentity}
              onEditDestination={() => {
                // Closing first: leaving the modal open behind the setup screen
                // would put two destination fields on screen at once.
                setIsTravelIdentityOpen(false);
                setViewMode("tripSetup");
              }}
              onClose={() => setIsTravelIdentityOpen(false)}
            />
          )}
          {isVisaModalOpen && travelCountry && (
            <VisaCheckModal
              destination={travelCountry}
              defaultOrigin={originCountry}
              onClose={() => setIsVisaModalOpen(false)}
              onSaveInfo={handleSaveVisaInfo}
              onAddVisaExpense={handleAddVisaExpense}
            />
          )}
          <QRShareModal
            isOpen={isShareModalOpen}
            onClose={() => setIsShareModalOpen(false)}
            currentTripName={
              currentTripName || (currentLoadedTripId ? t('app.label.pastTrip') : undefined)
            }
            onScanToken={handleScanInviteToken}
            onManageTravelers={() => setIsCompanionsOpen(true)}
            onOpenPublicShare={activeDraftId ? () => setIsTripShareOpen(true) : undefined}
          />
          {isTripShareOpen && activeTripForSharing && (
            <TripShareSheet
              trip={activeTripForSharing}
              itinerary={itinerary}
              origin={typeof window !== "undefined" ? window.location.origin : ""}
              onClose={() => setIsTripShareOpen(false)}
              onPublish={handlePublishTrip}
              onUnpublish={handleUnpublishTrip}
            />
          )}
          {isGlobalActionOpen && (
            <GlobalActionSheet
              context={workspaceSection === "records" ? "wallet" : "travel"}
              onClose={() => setIsGlobalActionOpen(false)}
            onImportScreenshots={() => {
              setIsGlobalActionOpen(false);
              setIsScreenshotIntakeOpen(true);
            }}
              onJoinTrip={() => {
                setIsGlobalActionOpen(false);
                setIsJoinTripOpen(true);
              }}
              onCreatePost={openCommunityComposer}
              onCreateTrip={() => {
                setIsGlobalActionOpen(false);
                handleCreateNewTrip();
              }}
              onOpenBookshelf={() => {
                setIsGlobalActionOpen(false);
                setViewMode("bookshelf");
              }}
              onAddItineraryItem={activeDraftId ? openQuickItineraryAdd : undefined}
              /*
                「在這加批次匯入的入口吧」 — the reader is here, holding the pile.
                Only in the ledger: elsewhere the sheet offers 新增旅程 and friends,
                and an import with no trip open has nowhere to land.
              */
              onBatchImport={
                workspaceSection === "records"
                  ? () => {
                      setIsGlobalActionOpen(false);
                      batchReceiptInputRef.current?.click();
                    }
                  : undefined
              }
              onAiImport={() => {
                setIsGlobalActionOpen(false);
                setIsBookingImportOpen(true);
              }}
              onAddExpense={() => {
                setIsGlobalActionOpen(false);
                setViewMode("trip");
                // This one set no stage at all, so the form fell back to the
                // overview's — which is how 記帳 ＞ 旅行中 kept opening with
                // 行前 categories after the other five were unified.
                setExpenseFormPhase(phaseForNewExpense());
                setIsFormOpen(true);
              }}
            />
          )}
          {/*
            The picker behind 批次匯入收據. Multiple on purpose: the whole point
            is the pile, and one at a time is the thing being replaced.
          */}
          <input
            ref={batchReceiptInputRef}
            type="file"
            accept="image/*"
            multiple
            data-testid="ledger-batch-receipts"
            className="hidden"
            onChange={async (event) => {
              const files = event.target.files;
              if (!files?.length) return;
              setIsBatchScanning(true);
              setBatchProgress({ done: 0, total: files.length });
              try {
                await handleSmartScanBatch(files, (done, total) =>
                  setBatchProgress({ done, total }),
                );
              } finally {
                setIsBatchScanning(false);
                setBatchProgress({ done: 0, total: 0 });
                event.target.value = "";
              }
            }}
          />
          {/*
            Reading ten receipts takes long enough that a silent screen reads as
            a screen that did nothing, and a second tap starts the whole batch
            over.
          */}
          {/*
            Never over a question. The spinner is the batch saying 「still
            working」, and while it is waiting on an answer about duplicates the
            thing to show is the answer, not the wait.
          */}
          {isBatchScanning && !duplicatePrompt && (
            <div
              data-testid="batch-scanning"
              className={`fixed inset-0 ${OVERLAY.modal} flex flex-col items-center justify-center gap-3 bg-slate-950/50`}
            >
              <div className="h-10 w-10 animate-spin rounded-full border-4 border-white/30 border-t-white" />
              <p data-testid="batch-progress" className="text-sm font-black text-white">
                {/*
                  The last photograph and the work after it are different
                  states. Both read as 「第 6/6 張」 before, so a batch that was
                  checking for duplicates looked identical to one that had hung.
                */}
                {batchProgress.total === 0
                  ? t('app.receipt.reading')
                  : batchProgress.done >= batchProgress.total
                    ? t('app.receipt.organizing')
                    : t('app.receipt.readingProgress', { done: batchProgress.done + 1, total: batchProgress.total })}
              </p>
              {/* A bar as well as a number: at a glance, is it moving. */}
              {batchProgress.total > 0 && (
                <div className="h-1.5 w-44 overflow-hidden rounded-full bg-white/25">
                  <div
                    className="h-full rounded-full bg-white transition-all duration-300"
                    style={{ width: `${(batchProgress.done / batchProgress.total) * 100}%` }}
                  />
                </div>
              )}
              <p className="text-xs text-white/70">{t('app.receipt.batchPatience')}</p>

            </div>
          )}
          {isSettlementOpen && (
            <div className={`fixed inset-0 ${OVERLAY.sheet} flex items-center justify-center bg-slate-950/40 p-3 sm:p-6`}>
              <div className="max-h-[85vh] w-full max-w-md overflow-y-auto">
                <SettlementFlow
                  expenses={settlementVisibleExpenses}
                  outstandingExpenses={outstandingExpenses}
                  members={buildTripMembers(
                    settlementTripId,
                    settlementOwnerUserId,
                    ownerDisplayName,
                    companions,
                    friends,
                  )}
                  batches={settlementBatches}
                  tripId={settlementTripId}
                  onSaveBatch={handleSaveSettlementBatch}
                  onUpdateBatch={handleUpdateSettlementBatch}
                  onDeleteBatch={handleDeleteSettlementBatch}
                  onOpenDisputes={(expense) => setDisputeExpenseId(expense.id)}
                  viewerMemberId={viewerMemberId}
                  tripName={currentTripName}
                  tripDateRange={tripStartDate && tripEndDate ? `${tripStartDate.replace(/-/g, "/")} - ${tripEndDate.replace(/-/g, "/")}` : ""}
                  onClose={() => setIsSettlementOpen(false)}
                />
              </div>
            </div>
          )}
        {/*
          購物清單, as a sheet over the workspace.

          「100%還原」 — the mock opens it from the overview, and
          `ShoppingListPanel` was mounted only on the older phase-tab screen
          this workspace replaced. Same panel and the same four handlers, so
          there is one shopping list rather than a second one that drifts.
        */}
        {/*
          旅程回顧. Every figure on it is derived in `tripRecap` from the
          itinerary and the ledger — the rated ledger, so the stars given at
          the till are the stars the review shows.
        */}
        {recapOpen && (
          <div className={`fixed inset-0 ${OVERLAY.sheet} overflow-y-auto bg-[#f6f7fc]`} data-testid="recap-screen">
            <TripRecapScreen
              trip={{
                name: currentTripName || t('app.label.thisTrip'),
                itinerary,
                travelCountry: tripDestinationDraft?.destinationCountry || travelCountry || "",
              }}
              expenses={ratedExpenses}
              today={new Date().toISOString().split("T")[0]}
              /* 「只需要算我自己」 — the reader's share, not the trip's total. */
              viewerMemberId={viewerMemberId}
              members={settlementMembers}
              onBack={() => setRecapOpen(false)}
              onOpenRecords={() => { setRecapOpen(false); setWorkspaceSection("records"); }}
              journals={journals}
              onWriteDiary={(itemId, text) => {
                /* Shown at once; the row is written behind it. */
                setJournals((current) => {
                  const next = { ...current };
                  if (text.trim()) next[itemId] = { ...next[itemId], text: text.trim() };
                  else delete next[itemId];
                  return next;
                });
                const tripId = activeDraftId || currentLoadedTripId;
                if (!tripId || !authUser?.id) return;
                void saveJournal({ tripId, itemId, authorId: authUser.id, text }).then((result) => {
                  if (result.status === "error") showToast(t('app.error.journalSaveFailed', { message: result.message }));
                });
              }}
              /*
                編輯這一天 / 新增行程, with that day already in hand — the form
                takes an `initialDate`, so the day being looked at is the day
                that opens rather than whatever the planner last had.
              */
              /*
                「如何給淺草寺評價」 — a star given while looking back, and the
                stop's own photographs. Both are columns on the item now, so
                both travel with the trip rather than with this phone.
              */
              onRateStop={(itemId, rating) =>
                handleUpdateItineraryItem(itemId, {
                  rating: rating > 0 ? rating : undefined,
                })
              }
              onAddStopPhotos={(itemId, shots) =>
                handleUpdateItineraryItem(itemId, {
                  photos: [
                    ...(itinerary.find((item) => item.id === itemId)?.photos ?? []),
                    ...shots,
                  ],
                })
              }
              onPlanDay={(date) => {
                setRecapOpen(false);
                setWorkspaceSection("planning");
                setItineraryFormDate(date);
                setItineraryFormItem(null);
              }}
            />
          </div>
        )}
        {shoppingSheetOpen && (
          <div
            className={`fixed inset-0 ${OVERLAY.modal} flex items-end justify-center bg-slate-900/40 p-3 sm:items-center`}
            onClick={() => setShoppingSheetOpen(false)}
            data-testid="shopping-sheet-overlay"
          >
            <div
              role="dialog"
              aria-label={t('app.shopping.ariaOpen')}
              data-testid="shopping-sheet"
              onClick={(event) => event.stopPropagation()}
              className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-[28px] bg-white p-4 shadow-[0_24px_70px_rgba(17,26,74,0.18)]"
            >
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-lg font-black text-[#11183d]">{t('app.shopping.heading')}</h2>
                <button
                  type="button"
                  aria-label={t('common.close')}
                  onClick={() => setShoppingSheetOpen(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-slate-400"
                >
                  <span aria-hidden className="text-lg leading-none">×</span>
                </button>
              </div>
              <ShoppingListPanel
                title={shoppingPanelTitle}
                shoppingList={shoppingList.filter((item) => item.phase === currentPhase)}
                onAddItem={handleAddShoppingItem}
                onRemoveItem={handleRemoveShoppingItem}
                onPurchaseItem={handlePurchaseShoppingItem}
                onUpdateItem={handleUpdateShoppingItem}
                onAddFromScreenshots={handleAddShoppingFromScreenshots}
                phase={currentPhase}
                makeId={generateId}
                /* 「拍收據的時候 就要自動對比購物清單」 — see `boughtFromReceipt`. */
                expenses={ratedExpenses}
                /*
                  Which two countries to compare. The trip's country against
                  where the traveller lives, unless this trip says otherwise.
                */
                tripCountry={tripCountry(
                  travelCountry || tripInspirationContext.destinationCountry,
                  flightAnchors,
                )}
                residenceCountryCode={userProfile.residenceCountryCode}
                comparisonCountryCode={comparisonCountryCode}
                onComparisonCountry={setComparisonCountryCode}
                onResidenceCountry={(code) =>
                  setUserProfile((profile) => ({ ...profile, residenceCountryCode: code }))
                }
              />
            </div>
          </div>
        )}
        </TripWorkspaceShell>
      </>
    );
  }

  return (
    <div className={containerClass}>
      {/*
        Whether this phone is running the build being discussed.

        An evening went to a fault fixed on the server while the phone kept
        running the bundle from before the fix, with nothing on either side
        able to say so.
      */}
      {duplicatePromptOverlay}
      {import.meta.env.DEV && (
        <DevViewerSwitcher
          roster={settlementMembers}
          viewerMemberId={viewerMemberId}
          resolvedMemberId={viewerResolution.memberId}
          resolvedReason={viewerResolution.reason}
          overrideMemberId={devViewerOverride}
          onOverride={setDevViewerOverride}
        />
      )}
      <ExpenseDisputeModal
        expense={expenses.find((e) => e.id === disputeExpenseId) || null}
        roster={settlementMembers}
        viewerMemberId={viewerMemberId}
        tripOwnerMemberId={activeOwnerMemberId}
        onClose={() => setDisputeExpenseId(null)}
        onRaise={(message) => {
          const target = expenses.find((e) => e.id === disputeExpenseId);
          if (target) handleRaiseDispute(target, message);
        }}
        onResolve={(disputeId, response) => {
          const target = expenses.find((e) => e.id === disputeExpenseId);
          if (target) handleResolveDispute(target, disputeId, response);
        }}
        onApprove={(disputeId, response) => {
          const target = expenses.find((e) => e.id === disputeExpenseId);
          if (target) handleApproveDisputeProposal(target, disputeId, response);
        }}
        onRevert={(disputeId) => {
          const target = expenses.find((e) => e.id === disputeExpenseId);
          if (target) handleRevertDisputeProposal(target, disputeId);
        }}
        onWithdraw={(disputeId) => {
          const target = expenses.find((e) => e.id === disputeExpenseId);
          if (target) handleWithdrawDispute(target, disputeId);
        }}
        onOpenExpense={(expense) => {
          setDisputeExpenseId(null);
          handleEditExpense(expense);
        }}
      />
      <ConfirmDialog
        request={confirmRequest}
        onCancel={() => setConfirmRequest(null)}
        onConfirm={() => {
          const pending = confirmRequest;
          // Close first: a second press finds nothing pending,
          // so an action can never run twice.
          setConfirmRequest(null);
          pending?.onConfirm();
        }}
      />
      <DeleteExpenseConfirmModal
        expense={pendingExpenseDeletion?.expense || null}
        adminCreatorName={pendingExpenseDeletion?.adminCreatorName}
        onCancel={() => setPendingExpenseDeletion(null)}
        onConfirm={handleConfirmExpenseDeletion}
      />
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed top-4 left-1/2 -translate-x-1/2 px-4 py-2 rounded-full shadow-lg z-[60] flex items-center gap-2 text-sm font-bold animate-fade-in-down ${
            toast.type === "error"
              ? "bg-red-500 text-white"
              : "bg-gray-800 text-white"
          }`}
        >
          {toast.type === "error" ? (
            <Trash2 size={16} className="text-white" />
          ) : (
            <CheckCircle size={16} className="text-emerald-400" />
          )}
          {toast.msg}
        </div>
      )}

      {/* Header */}
      <header data-safe-top style={{ ["--safe-top-base" as string]: "2rem" }} className="bg-white pb-4 px-6 sticky top-0 z-10 border-b border-gray-100">
        <div className="flex justify-between items-center mb-4">
          <div className="flex items-center gap-2 w-full">
            <button
              onClick={() => setViewMode("bookshelf")}
              className="p-1.5 hover:bg-gray-100 rounded-full text-gray-500 transition-colors flex-shrink-0"
              title={t('app.nav.backToShelf')}
            >
              <ArrowLeft size={24} />
            </button>

            {/* Editable Trip Name & Date Range */}
            <div className="flex-1 min-w-0 mx-2">
              <input
                type="text"
                value={currentTripName}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder={t('app.trip.namePlaceholder')}
                className="text-xl font-black text-brand-900 tracking-tight bg-transparent border-b border-transparent hover:border-gray-300 focus:border-brand-500 outline-none w-full transition-all placeholder:text-gray-300"
              />
              {(expenses.length > 0 || tripStartDate) && (
                <div className="flex items-center gap-1 text-xs text-gray-400 font-bold mt-1 ml-0.5">
                  <CalendarDays size={12} />
                  {tripDateRangeDisplay}
                </div>
              )}
            </div>

            <div className="flex items-center gap-1 flex-shrink-0">
              <button
                onClick={handleEditTrip}
                className="p-2.5 rounded-full bg-white text-gray-400 hover:bg-brand-50 hover:text-brand-600 transition-colors flex items-center justify-center"
                title={t('app.trip.edit')}
                aria-label={t('app.trip.edit')}
              >
                <Pencil size={19} />
              </button>
              <button
                onClick={() => setIsTravelIdentityOpen(true)}
                className={`p-2.5 rounded-full transition-colors flex items-center justify-center border-2 ${travelCountry ? "bg-brand-50 border-brand-200 text-brand-600" : "bg-gray-50 border-transparent text-gray-400 hover:bg-gray-100"}`}
                title={t('app.trip.travelIdentity')}
              >
                <Globe size={20} />
              </button>
              <button
                onClick={() => setIsCompanionsOpen(true)}
                className={`p-2.5 rounded-full transition-colors relative flex items-center justify-center ${companions.length > 0 ? "bg-brand-50 text-brand-600" : "text-gray-400 hover:bg-gray-100"}`}
                title={t('app.trip.manageCompanions')}
              >
                <Users size={20} />
                {companions.length > 0 && (
                  <span className="absolute -top-1 -right-1 w-3.5 h-3.5 bg-red-500 rounded-full border-2 border-white"></span>
                )}
              </button>
              <button
                onClick={handleOpenShareModal}
                className="p-2.5 rounded-full bg-brand-50 text-brand-600 border border-brand-100 transition-colors flex items-center justify-center"
                title={t('app.trip.sharedLedger')}
              >
                <Share2 size={20} />
              </button>
            </div>
          </div>
        </div>
        <PhaseSelector currentPhase={currentPhase} onChange={setCurrentPhase} />
      </header>

      {/* Main Content */}
      <main className="flex-1 p-4 overflow-y-auto overflow-x-hidden">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentPhase}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.3, ease: "easeOut" }}
            className="space-y-6 pb-24"
          >
            {/* API Key Warning */}
            {/* The 「AI 功能尚未啟用」 banner used to live here. It tested for a
                browser-side VITE_GEMINI_API_KEY, but the key moved to the
                server long ago — so it fired on a working app and told people
                to set a variable that no longer does anything. Each AI feature
                reports its own failure where it happens. */}

            {currentPhase === "summary" ? (
              /* Full Screen Summary View */
              <div className="space-y-6">
                <TripSummaryModal
                  expenses={expenses}
                  onArchive={handleArchiveTrip}
                  taxRule={resolvedTaxRule}
                  variant="embedded"
                  initialTripName={currentTripName}
                  allowArchive={!currentLoadedTripId}
                  viewerMemberId={viewerMemberId}
                  ownerMemberId={activeOwnerMemberId}
                  members={settlementMembers}
                  batches={settlementBatches}
                  onOpenExpense={handleEditExpense}
                />
                <button
                  onClick={handleGenerateTravelBook}
                  className="w-full bg-gradient-to-r from-brand-600 to-indigo-600 text-white font-bold py-4 rounded-2xl flex items-center justify-center gap-2 shadow-lg shadow-brand-500/20 hover:scale-[1.02] transition-transform"
                >
                  <Sparkles size={20} /> {t('app.action.generateMemoir')}
                </button>
              </div>
            ) : (
              /* Standard Phase Views */
              <>
                <ItineraryCalendar
                  viewerUserId={currentUserId}
                  members={itineraryRoster}
                  areas={tripAreas}
                  savedPlaces={blockPlannerPlaces}
                  onFillBlock={handleFillDayBlock}
          onFillBlockManually={handleFillDayBlockManually}
          /*
            「順序還是錯 第一個怎麼會是四點」 — the way back for a day arranged by
            hand before the time-aware insert existed.
          */
          onSortByTime={handleSortDayByTime}
          /*
            「要有『無』的選項」 — a block decided against, so the planner stops
            offering restaurants under a lunch already answered.
          */
          emptiedSlotIds={emptiedSlotIds}
          onToggleEmptied={(slotId) => setEmptiedSlotIds((current) => toggleEmptied(current, slotId))}
                  items={itinerary}
                  startDate={tripStartDate}
                  endDate={tripEndDate}
                  destination={tripDestination}
                  destinationCountry={
                    tripDestinationDraft?.destinationCountry || travelCountry
                  }
                  onReorder={handleReorderItinerary}
                  onResequenceTimes={handleResequenceDayTimes}
                  onRescheduleItem={handleRescheduleItem}
                  onChangeDuration={handleChangeItemDuration}
                  onApplyFixedAdjustment={handleApplyFixedAdjustment}
                  onTogglePin={handleTogglePin}
                  onUpdateItem={handleUpdateItineraryItem}
                  onAdd={(date) => {
                    setItineraryFormDate(date);
                    setItineraryFormItem(null);
                  }}
                  onEdit={(item) => {
                    setItineraryFormDate(undefined);
                    setItineraryFormItem(item);
                  }}
                  onDelete={handleDeleteItineraryItem}
                />
                {itineraryFormItem !== undefined && (
                  <ItineraryItemForm
                    viewerUserId={currentUserId}
                    item={itineraryFormItem || undefined}
                    initialDate={itineraryFormDate}
                    startDate={tripStartDate}
                    endDate={tripEndDate}
                    destinationLatitude={tripDestinationCoordinates?.latitude}
                    destinationLongitude={tripDestinationCoordinates?.longitude}
                    destinationCountry={
                      tripDestinationDraft?.destinationCountry
                    }
                    travelCountry={travelCountry}
                    onSave={handleSaveItineraryItem}
                    onCancel={() => setItineraryFormItem(undefined)}
                  />
                )}
                {flightAnchorsSection}
                <StayUploadCard
                  itinerary={itinerary}
                  flightArrivals={flightArrivals(flightAnchors)}
                  destinationCountry={tripInspirationContext.destinationCountry || travelCountry}
                  onAddItems={handleAddStayItems}
                  onRemoveItem={handleDeleteItineraryItem}
                />
                {rentalCard}
                {optionalPlanSections}
                <ItineraryPlanningAssistant
                  destination={tripDestination}
                  startDate={tripStartDate}
                  endDate={tripEndDate}
                  itinerary={itinerary}
                  inspirations={savedInspirations}
                  flights={flightAnchors}
                  onInspirationsChange={setSavedInspirations}
                  onApply={handleApplyItineraryProposal}
                />

                <Dashboard
                  refundableCustomCategories={refundableCustomCategories}
                  members={buildTripMembers(
                    activeDraftId || currentLoadedTripId || "active",
                    settlementOwnerUserId,
                    ownerDisplayName,
                    companions,
                    friends,
                  )}
                  expenses={selectSpendingExpenses(expenses)}
                  batches={settlementBatches}
                  companions={companions}
                  onExport={handleExport}
                  onAddCash={() => handleQuickAdd(Category.EXCHANGE)}
                  onAddExpense={handleSaveExpense}
                  currentPhase={currentPhase}
                  taxRule={resolvedTaxRule}
                  travelRules={travelRules}
                  visaInfo={visaInfo}
                  onOpenSettlement={handleOpenSettlement}
                  onSettleRefund={() => handleOpenRefundSettlement()}
                  onToggleRefundedAtPurchase={handleToggleRefundedAtPurchase}
            onToggleRefundIneligible={handleToggleRefundIneligible}
                  onRecordActualRefund={handleRecordActualRefund}
                  viewerMemberId={viewerMemberId}
                />

                {/* Phase Specific Context Card */}
                <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100 relative overflow-hidden group">
                  <div className="absolute top-0 right-0 p-8 opacity-[0.03] group-hover:opacity-[0.05] transition-opacity pointer-events-none">
                    {currentPhase === "pre" && <ShoppingBag size={120} />}
                    {currentPhase === "during" && <Globe size={120} />}
                    {currentPhase === "post" && <Award size={120} />}
                  </div>

                  <div className="relative z-10">
                    <div className="flex items-center justify-between mb-6">
                      <div>
                        <h3 className="text-lg font-black text-gray-900">
                          {currentPhase === "pre" && t('app.phase.pre.title')}
                          {currentPhase === "during" && t('app.phase.during.title')}
                          {currentPhase === "post" && t('app.phase.post.title')}
                        </h3>
                        <p className="text-xs text-gray-400 font-bold">
                          {currentPhase === "pre" && t('app.phase.pre.blurb')}
                          {currentPhase === "during" &&
                            t('app.phase.during.blurb')}
                          {currentPhase === "post" && t('app.phase.post.blurb')}
                        </p>
                      </div>
                      <div className="bg-brand-50 text-brand-600 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest">
                        {currentPhase}
                      </div>
                    </div>

                    <div className="space-y-6">
                      {currentPhase === "pre" && (
                        <PreTripChecklist
                          onQuickAddCategory={handleQuickAdd}
                          expenses={expenses}
                        />
                      )}

                      {currentPhase === "post" && (
                        <PostTripChecklist
                          onQuickAddCategory={handleQuickAdd}
                          expenses={expenses}
                        />
                      )}

                      {/* Shared Shopping List Panel */}
                      <ShoppingListPanel
                        title={shoppingPanelTitle}
                        shoppingList={shoppingList.filter(
                          (item) => item.phase === currentPhase,
                        )}
                        onAddItem={handleAddShoppingItem}
                        onRemoveItem={handleRemoveShoppingItem}
                        onPurchaseItem={handlePurchaseShoppingItem}
                        onUpdateItem={handleUpdateShoppingItem}
                        /* The same pair as the other mount; one list, one comparison. */
                        tripCountry={tripCountry(
                          travelCountry || tripInspirationContext.destinationCountry,
                          flightAnchors,
                        )}
                        residenceCountryCode={userProfile.residenceCountryCode}
                        comparisonCountryCode={comparisonCountryCode}
                        onComparisonCountry={setComparisonCountryCode}
                        onResidenceCountry={(code) =>
                          setUserProfile((profile) => ({ ...profile, residenceCountryCode: code }))
                        }
                      />
                    </div>
                  </div>
                </div>

                {/* Expense List Section */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between px-2">
                    <h3 className="font-bold text-gray-700 flex items-center gap-2">
                      <Receipt size={18} className="text-gray-400" />
                      {currentPhase === "pre" && t('app.phase.pre.tab')}
                      {currentPhase === "during" && t('app.phase.during.tab')}
                      {currentPhase === "post" && t('app.phase.post.tab')}
                    </h3>
                    <span className="text-[10px] font-black text-gray-400 bg-gray-100 px-2 py-1 rounded-full uppercase tracking-tighter">
                      {filteredExpenses.length} ITEMS
                    </span>
                  </div>

                  <DisputeNoticeBanner
                    notices={disputeNotices}
                    onOpen={openDisputeNotice}
                    onDismiss={notice => dismissDisputeNotice(notice.id)}
                  />
                  <ExpenseList
                    refundableCustomCategories={refundableCustomCategories}
                    expenses={filteredExpenses}
                    onDelete={handleDeleteExpense}
                    onEdit={handleEditExpense}
                    taxRule={resolvedTaxRule}
                    viewerMemberId={viewerMemberId}
                    tripOwnerMemberId={activeOwnerMemberId}
                    members={settlementMembers}
                    onOpenDisputes={(expense) => setDisputeExpenseId(expense.id)}
                  />
                </div>
              </>
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Floating Action Button (Only show if NOT in summary) */}
      {currentPhase !== "summary" && (
        <div className="fixed bottom-6 right-6 z-40 md:absolute md:right-6 md:bottom-6">
          <button
            onClick={() => {
              setExpenseFormPhase(phaseForNewExpense());
              setIsFormOpen(true);
            }}
            className="bg-brand-600 hover:bg-brand-700 text-white p-4 rounded-full shadow-lg shadow-brand-500/30 transition-transform hover:scale-105 active:scale-95 flex items-center justify-center"
          >
            <Plus size={28} />
          </button>
        </div>
      )}

      {/* Expense Modal */}
      {isFormOpen && (
        <ExpenseForm
          currentPhase={
            expenseFormPhase ||
            (currentPhase === "summary" ? "post" : currentPhase)
          }
          customCategories={customCategories}
          onAddCustomCategory={handleAddCustomCategory}
          onRemoveCustomCategory={handleRemoveCustomCategory}
          existingExpenses={expenses}
          companions={companions}
          ownerMemberId={activeOwnerMemberId}
              ownerName={ownerDisplayName}
              viewerMemberId={viewerMemberId}
          viewerIdentified={viewerResolution.isResolved}
              proposalMode={isProposalMode}
          initialCategory={initialFormCategory}
          initialDescription={initialFormDescription}
          initialAmount={initialFormAmount}
          initialCurrency={initialFormCurrency}
          linkedItemId={formLinkedItemId}
          initialData={editingExpense}
          taxRule={resolvedTaxRule}
          travelRules={travelRules}
          onSubmit={handleSaveExpense}
          onClose={handleCloseForm}
          onRequestDelete={handleRequestDeleteFromForm}
          onManageMembers={() => setIsCompanionsOpen(true)}
        />
      )}

      {/*
        The screenshot reader, reachable without a trip. 「要準備幫用戶切片」 — the
        slicing, the choosing and the saving are the component's own; the only
        thing the root entry changes is that there is no day to add to, so
        `onAddItems` is omitted and the collection is the one destination.
      */}
      {isScreenshotIntakeOpen && (
        <div
          className={`fixed inset-0 ${OVERLAY.sheet} flex items-end justify-center bg-slate-950/40 p-3 sm:items-center sm:p-6`}
          onClick={() => setIsScreenshotIntakeOpen(false)}
        >
          <div
            className="max-h-[86vh] w-full max-w-2xl overflow-y-auto rounded-[28px] bg-white p-4 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-black text-[#11183d]">{t('app.import.notesScreenshotHeading')}</h2>
              <button
                type="button"
                data-testid="close-screenshot-intake"
                onClick={() => setIsScreenshotIntakeOpen(false)}
                className="min-h-9 rounded-xl px-3 text-xs font-black text-slate-500"
              >
                {t('common.close')}
              </button>
            </div>
            <ScreenshotItineraryIntake
              dates={[]}
              destination={tripInspirationContext.destination}
              destinationCountry={tripInspirationContext.destinationCountry || travelCountry}
              onSaveToCollection={handleSaveScreenshotPlaces}
            />
          </div>
        </div>
      )}

      {isSettlementOpen && (
        <div className={`fixed inset-0 ${OVERLAY.sheet} flex items-center justify-center bg-slate-950/40 p-3 sm:p-6`}>
          <div className="max-h-[85vh] w-full max-w-md overflow-y-auto">
            <SettlementFlow
              expenses={settlementVisibleExpenses}
              outstandingExpenses={outstandingExpenses}
              members={buildTripMembers(
                settlementTripId,
                settlementOwnerUserId,
                ownerDisplayName,
                companions,
                friends,
              )}
              batches={settlementBatches}
              tripId={settlementTripId}
              onSaveBatch={handleSaveSettlementBatch}
              onUpdateBatch={handleUpdateSettlementBatch}
              onDeleteBatch={handleDeleteSettlementBatch}
              onOpenDisputes={(expense) => setDisputeExpenseId(expense.id)}
              viewerMemberId={viewerMemberId}
              tripName={currentTripName}
              tripDateRange={tripStartDate && tripEndDate ? `${tripStartDate.replace(/-/g, "/")} - ${tripEndDate.replace(/-/g, "/")}` : ""}
              onClose={() => setIsSettlementOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Companions Modal */}
      {isCompanionsOpen && (
        <CompanionsModal
          companions={companions}
          ownerName={ownerDisplayName}
          friends={friends}
          onAdd={handleAddCompanion}
          onAddFriendToTrip={handleAddFriendToTrip}
          onRemove={handleRemoveCompanion}
          onClose={() => setIsCompanionsOpen(false)}
        />
      )}

      {bookingImportSheet}
      {planBriefScreen}

      {/* Country Settings Modal */}
      {isCountryModalOpen && (
        <CountrySettingsModal
          initialCountry={travelCountry}
          onSave={handleSaveCountry}
          onClose={() => setIsCountryModalOpen(false)}
          isLoading={isFetchingTaxRule}
        />
      )}
      {isTravelIdentityOpen && (
        <TravelIdentityModal
          tripId={activeDraftId || currentLoadedTripId}
          destination={tripDestination}
          destinationCountry={tripDestinationDraft?.destinationCountry}
          startDate={tripStartDate}
          endDate={tripEndDate}
          passports={profilePassports}
          defaultPassportId={userProfile.defaultPassportId}
          selectedPassportId={selectedPassportId}
          travelRules={travelRules}
          onResearchTravelRules={handleResearchTravelRules}
          onSave={handleSaveTravelIdentity}
          onClose={() => setIsTravelIdentityOpen(false)}
        />
      )}

      {/* Visa Check Modal (New) */}
      {isVisaModalOpen && travelCountry && (
        <VisaCheckModal
          destination={travelCountry}
          defaultOrigin={originCountry}
          onClose={() => setIsVisaModalOpen(false)}
          onSaveInfo={handleSaveVisaInfo}
          onAddVisaExpense={handleAddVisaExpense}
        />
      )}

      {/* Travel Book Modal */}
      {isTravelBookOpen && travelBook && (
        <div className={`fixed inset-0 ${OVERLAY.alert} flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in`}>
          <div className="w-full max-w-lg relative">
            <button
              onClick={() => setIsTravelBookOpen(false)}
              className="absolute -top-12 right-0 text-white hover:text-brand-200 transition-colors"
            >
              <Plus size={32} className="rotate-45" />
            </button>
            <TravelBookView
              book={travelBook}
              onShare={() => showToast(t('app.toast.sharingComingSoon'))}
            />
          </div>
        </div>
      )}

      <QRShareModal
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
        currentTripName={
          currentTripName || (currentLoadedTripId ? t('app.label.pastTrip') : undefined)
        }
        onScanToken={handleScanInviteToken}
        onManageTravelers={() => setIsCompanionsOpen(true)}
      />
    </div>
  );
};

export default App;

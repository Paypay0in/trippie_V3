
import express from "express";
import { imageSearchConfig, searchProductImage } from "./services/productImageSearch";
import { searchCandidates, SearchCandidate, SearchedQuote } from "./services/priceFromSearch";
import { readPage } from "./services/priceFromPage";
import { isTrustedShop } from "./services/trustedShops";
import { matchProduct, packSizeIn } from "./services/productMatch";
import { comparisonCountry } from "./services/comparisonCountries";
import { readFileSync } from "node:fs";
import { createServer } from "http";
import { Server } from "socket.io";
import { createServer as createViteServer, loadEnv } from "vite";
import path from "path";
import { extractReadableText, officialUrlsFromAnswer } from "./services/officialPageText";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";
import { outputLanguageRule } from "./services/aiOutputLanguage";
import { API_LANGUAGE_HEADER } from "./services/apiLanguageHeader";
import { resolveLanguage, type SupportedLanguage } from "./i18n/languages";
import { markDepartureTiming, withRequiredPreparation } from "./services/planPreparationCoverage";
import { stripPriceClaims } from "./services/priceClaims";
import { clusterSavedPlaces } from "./services/placeClusters";
import { advanceBookingPlaces } from "./services/placeCommerceCatalogue";
import { registerNearbyRestaurantsRoute } from "./services/nearbyRestaurantsLookup";
import { fetchTransitousLeg, transitousEnabled } from "./services/transitousRouting";
import { isNetworkError, isOverloadedError, isQuotaError, isRetryableProviderError, shouldTryNextModel } from "./services/providerFailure";
import { createModelLadder, LADDER_PASSES, PASS_PAUSE_MS } from "./services/modelLadder";
import { isExpandableMapsLink } from "./services/mapsLinkInput";
import { cityFromComponents, districtFromComponents } from "./services/addressComponents";
import { chooseMerchantPlace, merchantSearchQuery, placeLanguageFor } from "./services/merchantPlaceQuery";
import { registerPlaceCommerceRoute } from "./services/placeCommerceLookup";
import {
  exchangeRatePrompt,
  extractExchangeRate,
  imageExpensePrompt,
  isCurrencyCode,
  isSupportedImageMime,
  normalizeParsedExpense,
  parseIsThin,
  INTAKE_MODELS,
  rateFromFxResponse,
  historicalRate,
  resolveImageMime,
  textExpensePrompt,
} from "./services/expenseIntake";
import { localToday } from "./services/localDate";
import { normalizeParsedStay, stayPrompt } from "./services/stayIntake";
import { normalizeParsedRental, rentalPrompt } from "./services/rentalIntake";
import { SCREENSHOT_KINDS, normalizeScreenshotKind, screenshotKindPrompt } from "./services/screenshotKind";
import { assignFlightsToLegs, flightPrompt } from "./services/flightIntake";
import { checkProposedChanges } from "./services/adjustmentChanges";
import { normalizeItinerarySlices } from "./services/itineraryImageSlices";
import { earliestFreeStartByDate, fixedAnchorScheduleFromSnapshot, latestFreeStartByDate } from "./services/itineraryDayFloor";
import { enumerateTripDates } from "./services/tripDates";
import { googleUsageSnapshot, recordGoogleCall } from "./services/googleSkuUsage";
import { redirectCacheControl } from "./services/placePhotoRedirectCache";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * What every model has to be told before it says anything about the world.
 *
 * One night produced two failures of the same shape. The entry checklist said
 * the K-ETA exemption ran 「至 2024 年底」 and that 「由於您的旅遊日期為 2026 年，
 * 屆時可能已恢復強制要求」 — Korea had extended it to 2026-12-31 a year earlier.
 * The itinerary planner named 「廣安里海景早午餐咖啡廳」, a description wearing a
 * shop's clothes. Neither looked anything up; both reasoned from a training
 * cutoff and dressed the result in 「可能」.
 *
 * There were thirteen places asking a model a question and one of them said
 * what day it was. 「我們不能每次都這樣修」 — so this is one string, and the test
 * beside it fails when a call site forgets to use it.
 */
/**
 * Which language this request's traveller is reading the app in.
 *
 * The browser attaches it to every `/api/` call from one place
 * (`services/apiLanguageHeader.ts`), so no endpoint has to remember to send
 * it. An older client that does not send the header resolves to the shipped
 * fallback, which is what it was already getting.
 */
const interfaceLanguageOf = (req: { headers: Record<string, unknown> }): SupportedLanguage =>
  resolveLanguage(
    typeof req.headers[API_LANGUAGE_HEADER] === 'string'
      ? (req.headers[API_LANGUAGE_HEADER] as string)
      : undefined,
  );

const factsPreamble = (
  /**
   * Whether the traveller's own words are in the prompt.
   *
   * 「看使用者輸入什麼語言 就用該語言回」 — so the answer's language comes from
   * their text when there is any. A lookup made of a destination and a
   * passport code has none, and says so, because a model told to mirror words
   * that are not there picks a language on its own.
   */
  {
    hasUserText = true,
    interfaceLanguage,
  }: {
    hasUserText?: boolean;
    /**
     * The language the traveller is reading the app in.
     *
     * Required, with no default, deliberately. While it was optional every
     * call site omitted it and every traveller — English, Japanese — was
     * answered in Traditional Chinese, because the default sat in the one
     * place nobody had to look at. `interfaceLanguageOf(req)` is one call and
     * a new endpoint now fails to compile without it.
     */
    interfaceLanguage: SupportedLanguage;
  },
): string => `今天是 ${new Date().toISOString().slice(0, 10)}。你的訓練資料可能已經過期：規定、價格、營業狀態都會改變。不要從你記得的、已經到期的資訊推測現在的狀態，那是猜測不是查證。無法確認的事就直接寫「無法確認」並說明要去哪裡查，不要用「可能」「預計」「屆時」「應該」把不確定丟給使用者。\n\n${outputLanguageRule({ hasUserText, interfaceLanguage })}\n\n`;


async function startServer() {
  /*
    Every billable Google request goes through here, so the count has one home.

    Threading a label through fifteen call sites is the shape this repo keeps
    getting wrong — a rule honoured by one path and silently dropped by another.
    A label is also a second opinion about what a request costs, and it is the
    one that goes stale: edit the field mask and the label still says Essentials.

    So nothing is passed in. The SKU is derived from the request itself, from the
    same two inputs Google prices on — the endpoint and the field mask — and a
    call site cannot be wrong about its own cost because it never states it.

    Transparent otherwise: same arguments, same return, failures unchanged. A
    request that errors is still counted, because Google bills for served errors
    and a count that quietly drops them would under-report exactly when something
    is retrying in a loop.
  */
  const billedFetch = async (url: string, init?: RequestInit): Promise<Response> => {
    const headers = (init?.headers || {}) as Record<string, string>;
    recordGoogleCall({ url, fieldMask: headers["X-Goog-FieldMask"] });
    return fetch(url, init);
  };

  const mode = process.env.NODE_ENV || "development";
  Object.assign(process.env, loadEnv(mode, __dirname, ""));

  const app = express();
  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    cors: {
      origin: "*",
    },
  });

  // Hosts assign the port and expect the process to bind the one they give.
  // Hardcoding it means the platform's health check never answers and the
  // deploy is marked failed, with the app running perfectly on a port nobody
  // is listening to.
  const PORT = Number(process.env.PORT) || 3000;

  // In-memory store for shared trips
  // In a real app, this would be a database
  const sharedTrips: Record<string, any> = {};
  const placePhotoCache = new Map<string, { expiresAt: number; value: unknown }>();
  /** Reviews are quoted, never stored: five minutes, same as the photos. */
  const placeReviewsCache = new Map<string, { expiresAt: number; value: unknown[] }>();
  /** Google's own facts about a place, cached like its photo is. */
  const placeBasicsCache = new Map<string, { expiresAt: number; value: unknown }>();
  /*
    A place's photo *resource names* — `places/X/photos/Y`, which do not expire.

    「我們要盡量不要有多的呼叫量」. Refreshing a photo used to mean one Details
    call plus one media lookup per photo, because only the signed URL was kept
    and it dies in minutes. The resource name is the stable half of that
    answer, so caching it long means a refresh pays for the media lookup alone
    and the Details call happens once per place.

    Google's caching limits are about the *content*; a resource name is an
    identifier, in the same family as the `place_id` its policy exempts. The
    signed image URL below is still held only for the minutes it is valid.
  */
  const placePhotoNamesCache = new Map<string, { expiresAt: number; value: Array<{ name: string; attribution?: { displayName?: string; uri?: string } }> }>();
  const PLACE_PHOTO_NAMES_TTL_MS = 30 * 24 * 60 * 60_000;
  /** A signed media URL, kept just under the life Google gives it. */
  const PLACE_PHOTO_URL_TTL_MS = 50 * 60_000;
  /** Lookups in progress, so concurrent misses for one place pay once. */
  const placePhotoInFlight = new Map<string, Promise<{ photos: Array<{ imageUrl: string; attribution?: { displayName?: string; uri?: string } }>; expiresAt: number } | null>>();


  const normalizeNumericRule = (value: any, _sourceBacked: boolean) => {
    if (!value || typeof value !== 'object' || typeof value.currency !== 'string' || !value.currency.trim()) return undefined;
    if (typeof value.minSpend !== 'number' || !Number.isFinite(value.minSpend) || value.minSpend < 0) return undefined;
    if (value.thresholdScope !== 'per_transaction') return undefined;
    const method = value.refundMethod;
    if (!method || method.type !== 'rate' || typeof method.rate !== 'number' || !Number.isFinite(method.rate) || method.rate <= 0 || method.rate >= 1) return undefined;
    const rule: any = { currency: value.currency.trim().toUpperCase(), minSpend: value.minSpend, thresholdScope: 'per_transaction', refundMethod: { type: 'rate', rate: method.rate } };
    for (const field of ['eligibleCategories', 'excludedCategories']) {
      if (value[field] !== undefined) {
        if (!Array.isArray(value[field]) || !value[field].every((item: unknown) => typeof item === 'string')) return undefined;
        rule[field] = value[field].map((item: string) => item.trim()).filter(Boolean);
      }
    }
    return rule;
  };

  /**
   * Returns the HTTP status when a provider error is a quota/rate-limit failure,
   * otherwise undefined. The Gemini SDK surfaces this inconsistently — sometimes
   * as `status`, sometimes only in the message — so check both.
   */
  const quotaStatusOf = (error: unknown): number | undefined =>
    (isQuotaError(error) ? 429 : undefined);

  /**
   * Whether the picture was fine and the service was not.
   *
   * 「上傳訂房，我剛剛傳同一個line截圖依然不行」 — the same screenshot that this
   * service read correctly twice in a row, taking 76 and 73 seconds. Under
   * that load some attempts simply fail, and every non-429 failure was being
   * reported as 「現在無法辨識訂房截圖，請手動輸入。」
   *
   * Those are opposite instructions. One says wait a moment and press it
   * again; the other says this will never work, go and type it in. Telling
   * somebody to give up on a picture the reader can actually read is the
   * worse of the two mistakes, and 「high demand」 is already distinguishable
   * — `isOverloadedError` has existed all along and only the retry loop used
   * it.
   */
  const serviceWasBusy = (error: unknown): boolean =>
    isQuotaError(error) || isOverloadedError(error) || isNetworkError(error);

  /** Models wrap JSON in a markdown fence often enough to be worth stripping. */
  const cleanModelJson = (raw: string) => raw.replace(/```json|```/g, "").trim() || "null";

  /**
   * Whether another attempt could plausibly succeed.
   *
   * Deliberately broad: a rate limit reaches us as 429, as RESOURCE_EXHAUSTED,
   * as a 5xx, and sometimes only as prose in the message. Retrying a permanent
   * error costs two seconds; refusing to retry a transient one costs the
   * feature.
   */
  const isRetryable = isRetryableProviderError;

  /**
   * Retries a provider call through the transient failures the free tier
   * produces constantly.
   *
   * Measured against the live deployment: the same screenshot posted five times
   * gave 200, 200, 502, 429, 429. Without a retry the traveller sees 「請手動
   * 輸入」 on the third attempt and stops trusting the feature — which is worse
   * than a slow answer, because the point of the upload is not retyping a
   * boarding pass.
   *
   * The browser version this replaced already retried; that was lost in the
   * move to the server, which is the same "second path drops the first path's
   * guards" shape that keeps costing this project.
   */
  /*
    Remembered across requests, deliberately. The failure this avoids is not
    within one upload — it is the next upload walking the same dead rungs.
  */
  const ladder = createModelLadder();

  /**
   * Whether a failure is the search allowance being spent, not the thing
   * being unfindable.
   *
   * 「價格一定找得到 別騙我」 — and he was right to say so. Every grounded call
   * on this project's key answers 429: measured across all four models, plain
   * calls succeed and grounded ones do not. Google Search grounding is one
   * allowance for the whole project, which is already written down above the
   * ladder.
   *
   * Told apart because the two failures ask for opposite things from the
   * reader. 「查不到這個商品的售價」 says stop looking; 「今天的查詢次數用完了」
   * says try tomorrow, and only one of them is true.
   */
  const isSearchQuotaError = (error: unknown): boolean => {
    const value = error as { status?: number; code?: unknown; message?: unknown; response?: { status?: number } };
    return (value?.status ?? value?.response?.status) === 429
      || value?.code === 429
      || value?.code === "RESOURCE_EXHAUSTED"
      || /RESOURCE_EXHAUSTED|429|quota/i.test(String(value?.message || ""));
  };

  const withRetry = async <T>(call: () => Promise<T>, attempts = 3): Promise<T> => {
    let lastError: unknown;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try {
        return await call();
      } catch (error) {
        lastError = error;
        // A malformed request fails identically however many times it is sent.
        if (!isRetryable(error) || attempt === attempts - 1) throw error;
        /*
          A spent allowance does not refill in three seconds.

          Sleeping on a quota refusal buys nothing and costs the traveller the
          wait twice over, because the model below in the ladder has its own
          allowance and is the thing actually worth trying. The doc comment on
          `withModelFallback` has claimed this behaviour all along; only the
          code had not.
        */
        if (isQuotaError(error)) throw error;
        /*
          Nor does a model under load get better while you hold the line.

          Re-asking the same overloaded model is the most expensive thing this
          server does: a call against a throttled key measured 34.8 seconds
          just to answer 503, so three attempts is a hundred seconds spent on
          one rung while three untouched models wait below it. 「還是不行」 was
          the client timing out at 120 seconds on a request whose answer was
          sitting one model further down.

          Handed to the ladder instead, which is the thing that knows there is
          somewhere else to ask. A genuine network blip still retries here,
          because there is no other model to move to for one of those.
        */
        if (isOverloadedError(error)) throw error;
        // 1s, then 2s. Long enough for a per-minute bucket to refill a little,
        // short enough that someone holding a phone has not given up.
        await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** attempt));
      }
    }
    throw lastError;
  };

  /**
   * Runs a call against each model in turn until one is not out of quota.
   *
   * The free tier meters per model per day, twenty requests on the default
   * model — exhausted in one afternoon. Falling through to the next model is
   * not a trick; the quota is genuinely separate, so four models is four
   * allowances. All four were checked against the same boarding pass and read
   * it identically.
   *
   * A daily exhaustion does not recover within a request, so that case moves
   * straight to the next model instead of sleeping. Other transient failures
   * still get the backoff, per model.
   */
  const withModelFallback = async <T>(
    call: (model: string) => Promise<T>,
    /*
      Whether this answer is worth settling for.

      Separate from failure: a model can succeed and still hand back almost
      nothing — 「未命名消費 54,500」, no name, no lines — because the schema only
      requires an amount and a currency, and the weaker models in the list will
      meet exactly that bar. Trying the next one costs a second; accepting the
      thin answer costs the traveller the whole receipt.

      The last model's answer is returned whatever it says: by then there is
      nobody left to ask, and a number is better than an error.
    */
    accept?: (value: T) => boolean,
    /*
      Whether a quota refusal ends the ladder instead of walking it.

      The ladder exists because the per-model daily quota is genuinely
      separate: four models are four allowances. Google Search grounding is
      not metered that way — it is one allowance for the whole project — so a
      grounded call that is refused for quota will be refused by every model
      below it too.

      Measured rather than assumed, against this project's key:

        gemini-3-flash-preview   plain 429   search 429
        gemini-3.5-flash         plain OK    search 429
        gemini-3.5-flash-lite    plain OK    search 429
        gemini-3.1-flash-lite    plain OK    search 429

      Walking the ladder anyway spends four failed calls before the ungrounded
      retry even starts, and the traveller waits out every one of them.
    */
    stopOnQuota?: boolean,
  ): Promise<T> => {
    let lastError: unknown;
    let thin: { value: T } | undefined;
    // Round the models once quickly, then once more after a pause. See
    // `LADDER_PASSES`.
    for (let pass = 0; pass < LADDER_PASSES; pass += 1) {
      // Only worth a second lap if the first one actually failed.
      if (pass > 0) {
        if (!lastError) break;
        await new Promise(resolve => setTimeout(resolve, PASS_PAUSE_MS));
      }
      // Re-read, so the first pass's refusals order the second one.
      for (const model of ladder.order(INTAKE_MODELS)) {
      try {
        const value = await withRetry(() => call(model));
        if (!accept || accept(value)) return value;
        thin = { value };
        if (process.env.NODE_ENV !== "production") {
          console.warn(`[intake] ${model} answered thinly, trying the next model`);
        }
        continue;
      } catch (error) {
        lastError = error;
        // So the next request does not queue behind this same refusal.
        if (isQuotaError(error)) ladder.note(model, 'quota');
        else if (isOverloadedError(error) || isNetworkError(error)) ladder.note(model, 'busy');
        /*
          Step aside for anything the next model could survive.

          「他剛說無法解析」: one model answered `fetch failed` and the next 503
          高需求, and the fall-through only moved on for a quota error — so an
          overloaded model ended the request while three untouched models sat
          below it in the list.
        */
        if (stopOnQuota && isQuotaError(error)) throw error;
        if (!shouldTryNextModel(error)) throw error;
        if (process.env.NODE_ENV !== "production") {
          console.warn(`[intake] ${model} unavailable, trying the next model`);
        }
      }
      }
    }
    if (thin) return thin.value;
    throw lastError;
  };

  /**
   * Looks the shop up, and accepts the answer only if it is the same address.
   *
   * A place lookup always returns something. A confidently wrong coordinate is
   * worse than an empty column: it does not look missing, so nobody checks it,
   * and it lands in whatever is aggregated later.
   */
  const resolveMerchantPlace = async (
    merchant?: string,
    address?: string,
    country?: string,
  ): Promise<{ merchantPlaceId: string; merchantLatitude: number; merchantLongitude: number } | undefined> => {
    const query = merchantSearchQuery({ merchant, address });
    const apiKey = process.env.GOOGLE_MAPS_API_KEY;
    if (!query || !apiKey) return undefined;
    const response = await billedFetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.location",
      },
      /*
        Answered in the receipt's own language, which is the whole trick.

        Asked in zh-TW the live API returns 「Busanjin District, Jungang-daero」 —
        romanised, sharing no character with the Korean on the paper — and the
        comparison below has nothing to work with.
      */
      body: JSON.stringify({
        textQuery: query,
        maxResultCount: 5,
        ...(placeLanguageFor(address, country) ? { languageCode: placeLanguageFor(address, country) } : {}),
      }),
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) return undefined;
    const data = await response.json() as {
      places?: Array<{ id?: string; formattedAddress?: string; displayName?: { text?: string }; location?: { latitude?: number; longitude?: number } }>;
    };
    const chosen = chooseMerchantPlace(address, (data.places || []).map(place => ({
      placeId: place.id,
      latitude: place.location?.latitude,
      longitude: place.location?.longitude,
      formattedAddress: place.formattedAddress,
      displayName: place.displayName?.text,
    })), merchant);
    return chosen
      ? { merchantPlaceId: chosen.placeId, merchantLatitude: chosen.latitude, merchantLongitude: chosen.longitude }
      : undefined;
  };

  // A receipt photo is base64, so it arrives far larger than any other body
  // this server accepts. Its parser is mounted *before* the global 16kb one
  // because the global parser would reject the request first — express.json
  // skips a body it has already parsed, so the order is what makes this work.
  app.post("/api/expenses/parse-image", express.json({ limit: "12mb" }), async (req, res) => {
    const { base64Data, mimeType } = req.body ?? {};
    const imageMime = typeof base64Data === "string" && base64Data ? resolveImageMime(mimeType, base64Data) : null;
    if (!imageMime) { res.status(400).json({ error: "需要一張收據照片。" }); return; }
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) { res.status(503).json({ error: "現在無法辨識收據，請手動輸入。" }); return; }
    try {
      const ai = new GoogleGenAI({ apiKey });

      const response = await withModelFallback(model => ai.models.generateContent({
        model,
        contents: { parts: [{ inlineData: { mimeType: imageMime, data: base64Data } }, { text: imageExpensePrompt() }] },
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              description: { type: Type.STRING },
              amount: { type: Type.NUMBER },
              currency: { type: Type.STRING },
              category: { type: Type.STRING },
              date: { type: Type.STRING, description: "Transaction/Invoice Date" },
              travelStartDate: { type: Type.STRING, description: "Actual Travel Start Date (Flights/Hotels)" },
              travelEndDate: { type: Type.STRING, description: "Actual Travel End Date (Flights/Hotels)" },
              paymentMethod: { type: Type.STRING },
              country: { type: Type.STRING, description: "Inferred country in Traditional Chinese" },
              merchant: { type: Type.STRING, description: "Shop name exactly as printed" },
              // 「地址更能協助大數據分析」: a shared ledger is 「somebody actually went
              // here」, and a shop name is only a name until something says where.
              merchantAddress: { type: Type.STRING, description: "Shop address exactly as printed; omit when absent" },
              // 「幫用戶條列商品項目並翻譯用戶使用的語言」: both names, never one
              // replacing the other — the original is what is printed on the
              // paper in the traveller's hand.
              items: {
                type: Type.ARRAY,
                description: "Every product line on the receipt, in printed order",
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING, description: "Exactly as printed, untranslated" },
                    translatedName: { type: Type.STRING, description: "Same product in Traditional Chinese" },
                    quantity: { type: Type.NUMBER },
                    amount: { type: Type.NUMBER, description: "Line total in the receipt currency; negative for a discount" },
                  },
                  required: ["name"],
                },
              },
              // 「這收據上已經有實際退稅的資訊」: Korea's 즉시환급 slip prints the
              // refund it already took off, and the traveller was retyping it.
              taxRefundedAtPurchase: { type: Type.BOOLEAN, description: "Shop deducted the tax refund at the till" },
              taxRefundActual: { type: Type.NUMBER, description: "Refunded amount in the receipt currency (즉시환급)" },
              amountChargedAfterRefund: { type: Type.NUMBER, description: "Amount actually charged to the card (승인금액 / 신용카드)" },
              isUncertain: { type: Type.BOOLEAN, description: "True if low confidence" },
            },
            required: ["amount", "currency"],
          },
        },
      }), result => {
        /*
          A number with nothing around it is not a read receipt.

          「又沒有翻譯了」 traced to a stored record of 「未命名消費 54,500, 0 lines」:
          the schema requires only an amount and a currency, and the weaker
          models in the fallback list will return exactly that and no more.
        */
        try {
          return !parseIsThin(normalizeParsedExpense(JSON.parse(cleanModelJson(result.text ?? ""))));
        } catch {
          return false;
        }
      });
      const parsed = normalizeParsedExpense(JSON.parse(cleanModelJson(response.text ?? "")));
      if (!parsed) { res.status(422).json({ error: "這張照片看不出金額，請手動輸入。" }); return; }
      /*
        The shop, pinned to a place the app can count with.

        「地址更能協助大數據分析」: a text address is enough to read and useless to
        aggregate, because the same branch prints differently on every receipt.
        Never allowed to fail the parse — the bill is the answer somebody asked
        for, and a place id is a bonus on top of it.
      */
      const place = await resolveMerchantPlace(parsed.merchant, parsed.merchantAddress, parsed.country).catch(() => undefined);
      res.json(place ? { ...parsed, ...place } : parsed);
    } catch (error) {
      const status = quotaStatusOf(error) ?? 502;
      res.status(status).json({ error: serviceWasBusy(error) ? "辨識服務忙碌中，請稍後再試一次。" : "現在無法辨識收據，請手動輸入。" });
    }
  });

  /*
    Which parser a screenshot belongs to.

    「旅行靈感的截圖、租車或是訂了什麼旅遊票的截圖都可以上傳上來」 — one entry,
    several kinds of picture. This route does not read the document; it only
    says which of the five existing parsers should, and then that parser
    receives the picture unchanged with the prompt it was tuned for.

    Merging them into one prompt that reads anything was the alternative, and
    it is how each of them quietly gets worse at the one thing it is good at.
  */
  /**
   * A screenshot of something somebody wants to buy, read into list rows.
   *
   * 「上傳截圖 → AI 辨識整理 → 加入購物清單」. Shopping lists get built in
   * Instagram saves, 小紅書 posts and chat threads, and the work of moving one
   * into a trip is retyping — which is the reason it does not get done.
   *
   * Every field except the name is optional and every uncertain one is marked
   * 待確認 by the client, because a model reading a product shot is guessing at
   * the size and the shop far more often than at the name. A confident 230ml
   * that was never on the picture sends somebody to a counter for the wrong
   * bottle.
   *
   * No prices. A screenshot's price is whatever that post said on the day it
   * was written, and `docs/PRODUCT.md` already settles who owns a price: a
   * figure nobody looked up is 價格需確認, and the cheapest way to honour that
   * here is not to read one at all.
   */
  app.post("/api/shopping/parse-image", express.json({ limit: "12mb" }), async (req, res) => {
    const base64Data = typeof req.body?.base64Data === "string" ? req.body.base64Data : "";
    const mimeType = typeof req.body?.mimeType === "string" ? req.body.mimeType : "image/jpeg";
    if (!base64Data) { res.status(400).json({ error: "請選一張截圖。" }); return; }
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) { res.status(503).json({ error: "截圖辨識尚未設定，請改用手動新增。" }); return; }

    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await withModelFallback(model => ai.models.generateContent({
        model,
        contents: [{
          parts: [
            { inlineData: { data: base64Data, mimeType } },
            {
              text: `把這張截圖裡「想買的東西」讀出來。

規則：
1. 只讀圖片上看得到的字。看不到就不要填那個欄位，不要推測。
2. name 是商品名稱，必填；讀不出任何商品就回空陣列。
3. brand 品牌、spec 規格（容量、尺寸、色號、入數）、shop 在哪買，只有圖上寫了才填。
4. category 從這幾個挑一個最接近的：美妝保養、服飾、伴手禮、食品、電子、其他。不確定就填「其他」。
5. 不要讀價格，一個字都不要。
6. 同一個商品出現多次只回一筆。
7. 商品名和品牌保留原文寫法。
只回傳 JSON。`,
            },
          ],
        }],
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              products: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    brand: { type: Type.STRING },
                    spec: { type: Type.STRING },
                    shop: { type: Type.STRING },
                    category: { type: Type.STRING },
                  },
                  required: ["name"],
                },
              },
            },
            required: ["products"],
          },
        },
      }));

      const parsed = JSON.parse(response.text || "{}") as { products?: unknown };
      res.json({ products: Array.isArray(parsed.products) ? parsed.products : [] });
    } catch (error) {
      console.error("Shopping screenshot parse failed:", error);
      res.status(502).json({ error: "這張截圖現在讀不出來，請稍後再試或手動新增。" });
    }
  });

  app.post("/api/screenshots/kind", express.json({ limit: "12mb" }), async (req, res) => {
    const { base64Data, mimeType } = req.body ?? {};
    const imageMime = typeof base64Data === "string" && base64Data ? resolveImageMime(mimeType, base64Data) : null;
    if (!imageMime) { res.status(400).json({ error: "需要一張截圖。" }); return; }
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) { res.status(503).json({ error: "現在無法辨識截圖，請稍後再試。" }); return; }
    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await withModelFallback(model => ai.models.generateContent({
        model,
        contents: { parts: [{ inlineData: { mimeType: imageMime, data: base64Data } }, { text: screenshotKindPrompt() }] },
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: { kind: { type: Type.STRING, enum: [...SCREENSHOT_KINDS] } },
            required: ["kind"],
          },
        },
      }));
      // Never an error: an unreadable answer routes to the only parser that
      // can refuse a picture gracefully. See `normalizeScreenshotKind`.
      const parsed = JSON.parse(cleanModelJson(response.text ?? "{}"));
      res.json({ kind: normalizeScreenshotKind(parsed?.kind) });
    } catch (error) {
      const status = quotaStatusOf(error) ?? 502;
      res.status(status).json({ error: serviceWasBusy(error) ? "辨識服務忙碌中，請稍後再試一次。" : "現在無法辨識截圖，請稍後再試。" });
    }
  });

  // Same reasoning as the receipt route above: a booking screenshot is a photo,
  // so it needs its own parser ahead of the global limit.
  app.post("/api/stays/parse-image", express.json({ limit: "12mb" }), async (req, res) => {
    const { base64Data, mimeType } = req.body ?? {};
    const imageMime = typeof base64Data === "string" && base64Data ? resolveImageMime(mimeType, base64Data) : null;
    if (!imageMime) { res.status(400).json({ error: "需要一張訂房截圖。" }); return; }
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) { res.status(503).json({ error: "現在無法辨識訂房截圖，請手動輸入。" }); return; }
    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await withModelFallback(model => ai.models.generateContent({
        model,
        contents: { parts: [{ inlineData: { mimeType: imageMime, data: base64Data } }, { text: stayPrompt() }] },
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              hotelName: { type: Type.STRING },
              checkInDate: { type: Type.STRING, description: "YYYY-MM-DD" },
              checkOutDate: { type: Type.STRING, description: "YYYY-MM-DD" },
              checkInTime: { type: Type.STRING, description: "HH:mm, only if stated" },
              checkOutTime: { type: Type.STRING, description: "HH:mm, only if stated" },
              address: { type: Type.STRING },
              confirmationNumber: { type: Type.STRING },
              guestName: { type: Type.STRING },
              totalAmount: { type: Type.NUMBER },
              currency: { type: Type.STRING },
              isUncertain: { type: Type.BOOLEAN },
            },
            required: ["hotelName"],
          },
        },
      }));
      const stay = normalizeParsedStay(JSON.parse(cleanModelJson(response.text ?? "")));
      if (!stay) { res.status(422).json({ error: "這張截圖看不出住宿名稱，請手動輸入。" }); return; }
      res.json(stay);
    } catch (error) {
      const status = quotaStatusOf(error) ?? 502;
      res.status(status).json({ error: serviceWasBusy(error) ? "辨識服務忙碌中，請稍後再試一次。" : "現在無法辨識訂房截圖，請手動輸入。" });
    }
  });

  /**
   * A car hire arriving as a confirmation.
   *
   * 「可以在安排行程那加上租車訂單等 啥的 讓用戶可以上傳資訊」, and it answers the
   * question before it: a trip's brief can say a car exists but not which
   * days. The confirmation has a pickup and a drop-off, and those two moments
   * are the answer — which is why the dates matter more here than anything
   * else on the page.
   */
  app.post("/api/rentals/parse-image", express.json({ limit: "12mb" }), async (req, res) => {
    const { base64Data, mimeType } = req.body ?? {};
    const imageMime = typeof base64Data === "string" && base64Data ? resolveImageMime(mimeType, base64Data) : null;
    if (!imageMime) { res.status(400).json({ error: "需要一張租車訂單截圖。" }); return; }
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) { res.status(503).json({ error: "現在無法辨識租車訂單，請手動輸入。" }); return; }
    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await withModelFallback(model => ai.models.generateContent({
        model,
        contents: { parts: [{ inlineData: { mimeType: imageMime, data: base64Data } }, { text: rentalPrompt() }] },
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              company: { type: Type.STRING },
              pickUpDate: { type: Type.STRING, description: "YYYY-MM-DD" },
              pickUpTime: { type: Type.STRING, description: "HH:mm, only if stated" },
              dropOffDate: { type: Type.STRING, description: "YYYY-MM-DD" },
              dropOffTime: { type: Type.STRING, description: "HH:mm, only if stated" },
              pickUpLocation: { type: Type.STRING },
              dropOffLocation: { type: Type.STRING, description: "only if it differs from pickup" },
              carDescription: { type: Type.STRING },
              confirmationNumber: { type: Type.STRING },
              driverName: { type: Type.STRING },
              totalAmount: { type: Type.NUMBER },
              currency: { type: Type.STRING },
              isUncertain: { type: Type.BOOLEAN },
            },
            required: ["company"],
          },
        },
      }));
      const rental = normalizeParsedRental(JSON.parse(cleanModelJson(response.text ?? "")));
      if (!rental) { res.status(422).json({ error: "這張截圖看不出租車公司，請手動輸入。" }); return; }
      res.json(rental);
    } catch (error) {
      const status = quotaStatusOf(error) ?? 502;
      res.status(status).json({ error: serviceWasBusy(error) ? "辨識服務忙碌中，請稍後再試一次。" : "現在無法辨識租車訂單，請手動輸入。" });
    }
  });

  /**
   * Travel plans arriving as a screenshot.
   *
   * 「讓他讀取截圖中的旅行資訊，切片之後讓用戶可以加入行程」. Trips get planned in
   * other people's apps — a saved Instagram post, a blog, a friend's list in a
   * chat — and the work of getting them into Trippie is retyping, which is why
   * it does not happen.
   *
   * Cut into the same slices the community posts already use, so a screenshot
   * and a post produce the same kind of thing. The model reads; it does not
   * supply identity: a picture of the words 「甘川洞文化村」 is not a Google
   * place, and a placeId or an address invented here would send somebody to an
   * address that was never there.
   */
  app.post("/api/itinerary/parse-image", express.json({ limit: "12mb" }), async (req, res) => {
    const { base64Data, mimeType, destination, destinationCountry } = req.body ?? {};
    const imageMime = typeof base64Data === "string" && base64Data ? resolveImageMime(mimeType, base64Data) : null;
    if (!imageMime) { res.status(400).json({ error: "需要一張截圖。" }); return; }
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) { res.status(503).json({ error: "現在無法辨識截圖，請稍後再試。" }); return; }

    const where = [typeof destination === "string" ? destination.trim() : "", typeof destinationCountry === "string" ? destinationCountry.trim() : ""]
      .filter(Boolean).join("・");
    const prompt = `${factsPreamble({ interfaceLanguage: interfaceLanguageOf(req) })}這是一張使用者存下來的旅行截圖：可能是社群貼文、部落格、聊天訊息、行程表或景點列表。`
      + `\n\n把裡面「可以排進行程的東西」切成幾個項目，每個項目是一個地點或一件事。`
      + (where ? `\n這趟旅程的目的地是 ${where}，和這趟無關的地點不要列出來。` : "")
      + `\n\n規則：`
      + `\n1. type 只能是 place、food、hotel、activity、transport、tip。`
      + `\n2. title 用截圖裡實際出現的名稱，不要改寫成更漂亮的說法，也不要翻譯成其他語言。`
      + `\n3. placeName 填店名或景點名；截圖沒有寫出名稱就不要填。`
      + `\n4. 絕對不要產生 placeId、地址或座標——截圖上沒有這些，系統會自己去查。`
      + `\n5. suggestedStartTime 只有在截圖明確寫了時間時才填，格式 HH:mm；沒寫就不要填。`
      + `\n6. notes 放截圖裡真正有用的資訊，一則一個重點，每則不超過 25 個字：`
      + `\n   要排隊、幾點公休、必點什麼、怎麼去、多少錢、要注意什麼。最多 6 則。`
      + `\n   「很好玩」「值得推薦」「深受好評」這種沒有內容的句子一則都不要放。`
      + `\n   截圖沒提到的事一律不要補，寧可只有兩則也不要湊數。`
      + `\n   不要把同一件事換句話說寫成第二則。`
      + `\n7. summary 最多 25 個字，只寫「這是什麼」。`
      + `\n   不要寫成一段介紹文，不要用行銷語氣，不要重複同樣的意思。`
      + `\n   寫不出一句有內容的就留空。`
      + `\n8. 同一個地點只切一個項目，不要一句話切一個。`
      + `\n只回傳 JSON。`;

    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await withModelFallback(model => ai.models.generateContent({
        model,
        contents: { parts: [{ inlineData: { mimeType: imageMime, data: base64Data } }, { text: prompt }] },
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              slices: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    type: { type: Type.STRING, enum: ["place", "food", "hotel", "activity", "transport", "tip"] },
                    title: { type: Type.STRING },
                    placeName: { type: Type.STRING },
                    summary: { type: Type.STRING },
                    suggestedStartTime: { type: Type.STRING, description: "HH:mm, only if the screenshot states one" },
                    durationMinutes: { type: Type.NUMBER },
                    notes: {
                      type: Type.ARRAY,
                      items: { type: Type.OBJECT, properties: { text: { type: Type.STRING } }, required: ["text"] },
                    },
                  },
                  required: ["type", "title"],
                },
              },
            },
            required: ["slices"],
          },
        },
      }));
      const slices = normalizeItinerarySlices(JSON.parse(cleanModelJson(response.text ?? "")));
      if (slices.length === 0) { res.status(422).json({ error: "這張截圖看不出可以排進行程的地點，換一張再試試。" }); return; }
      res.json({ slices });
    } catch (error) {
      const status = quotaStatusOf(error) ?? 502;
      res.status(status).json({ error: serviceWasBusy(error) ? "辨識服務忙碌中，請稍後再試一次。" : "現在無法辨識截圖，請稍後再試。" });
    }
  });

  // A boarding pass is a photo too; same parser placement as the two above.
  app.post("/api/flights/parse-image", express.json({ limit: "12mb" }), async (req, res) => {
    const { base64Data, mimeType, tripStartDate, tripEndDate } = req.body ?? {};
    const imageMime = typeof base64Data === "string" && base64Data ? resolveImageMime(mimeType, base64Data) : null;
    if (!imageMime) { res.status(400).json({ error: "需要一張機票或登機證截圖。" }); return; }
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) { res.status(503).json({ error: "現在無法辨識機票，請手動輸入。" }); return; }
    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await withModelFallback(model => ai.models.generateContent({
        model,
        contents: {
          parts: [
            { inlineData: { mimeType: imageMime, data: base64Data } },
            { text: flightPrompt(typeof tripStartDate === "string" ? tripStartDate : undefined, typeof tripEndDate === "string" ? tripEndDate : undefined) },
          ],
        },
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              // An array because a round-trip confirmation shows both legs on
              // one screen. Reading only the first filled the outbound and left
              // the return blank, which reads as a half-broken upload.
              flights: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    direction: { type: Type.STRING, enum: ["OUTBOUND", "RETURN"] },
                    flightNumber: { type: Type.STRING },
                    departureAirport: { type: Type.STRING },
                    departureAirportIata: { type: Type.STRING },
                    departureDate: { type: Type.STRING, description: "YYYY-MM-DD, or MM-DD when the ticket prints no year" },
                    // The weekday beside the date, as printed. Most tickets
                    // state no year, and this is what pins it — see
                    // `yearFromWeekday`.
                    departureWeekday: { type: Type.STRING, description: "as printed: 二, Tue" },
                    departureTime: { type: Type.STRING, description: "HH:mm local" },
                    arrivalAirport: { type: Type.STRING },
                    arrivalAirportIata: { type: Type.STRING },
                    arrivalDate: { type: Type.STRING, description: "YYYY-MM-DD, or MM-DD when the ticket prints no year" },
                    arrivalTime: { type: Type.STRING, description: "HH:mm local" },
                    isUncertain: { type: Type.BOOLEAN },
                  },
                  required: ["departureDate", "departureTime"],
                },
              },
            },
            required: ["flights"],
          },
        },
      }));
      const legs = assignFlightsToLegs(JSON.parse(cleanModelJson(response.text ?? "")));
      if (!legs.OUTBOUND && !legs.RETURN) {
        res.status(422).json({ error: "這張截圖看不出起飛日期與時間，請手動輸入。" });
        return;
      }
      res.json(legs);
    } catch (error) {
      const status = quotaStatusOf(error) ?? 502;
      res.status(status).json({ error: serviceWasBusy(error) ? "辨識服務忙碌中，請稍後再試一次。" : "現在無法辨識機票，請手動輸入。" });
    }
  });

  app.use(express.json({ limit: "16kb" }));

  app.post("/api/expenses/parse-text", async (req, res) => {
    const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    if (!text || text.length > 500) { res.status(400).json({ error: "請描述這筆花費。" }); return; }
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) { res.status(503).json({ error: "現在無法自動辨識，請手動輸入。" }); return; }
    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await withModelFallback(model => ai.models.generateContent({
        model,
        contents: textExpensePrompt(text),
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              description: { type: Type.STRING },
              amount: { type: Type.NUMBER },
              currency: { type: Type.STRING },
              category: { type: Type.STRING },
              paymentMethod: { type: Type.STRING },
            },
            required: ["amount"],
          },
        },
      }));
      const parsed = normalizeParsedExpense(JSON.parse(cleanModelJson(response.text ?? "")));
      if (!parsed) { res.status(422).json({ error: "這句話看不出金額，請手動輸入。" }); return; }
      res.json(parsed);
    } catch (error) {
      const status = quotaStatusOf(error) ?? 502;
      res.status(status).json({ error: serviceWasBusy(error) ? "辨識服務忙碌中，請稍後再試一次。" : "現在無法自動辨識，請手動輸入。" });
    }
  });

  // The form has a stored fallback rate for every currency it offers, so a
  // failure here is a downgrade rather than a dead end — which is why this
  // answers with a plain status and no retry prompt.
  app.post("/api/exchange-rate", async (req, res) => {
    const { from, to, date } = req.body ?? {};
    const target = isCurrencyCode(to) ? to.trim().toUpperCase() : "TWD";
    if (!isCurrencyCode(from)) { res.status(400).json({ error: "需要幣別代碼。" }); return; }
    const source = from.trim().toUpperCase();
    if (source === target) { res.json({ rate: 1, rateDate: null }); return; }

    /*
      The rate on the day the money was spent, when that day is known.

      「10/3的 有辦法讓匯率 就用10/3的嗎」 — 18,000 KRW spent on 10/03 was being
      converted at the rate of whatever day the ledger happened to be opened, so
      the same purchase was worth a different number of TWD every week. What was
      paid is a fact about one date and does not move afterwards.
    */
    const on = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
    if (on) {
      const historical = await historicalRate(source, target, on);
      if (historical !== null) { res.json({ rate: historical, rateDate: on }); return; }
      // No reading for that day — a weekend, or a feed that has not got back
      // that far. Today's rate is still better than refusing the entry, and the
      // response says which day it is actually for.
    }

    // A published rates feed first: no key, no quota, and authoritative in a
    // way a language model reading search results is not.
    try {
      const response = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(source)}`, { signal: AbortSignal.timeout(6_000) });
      if (response.ok) {
        const rate = rateFromFxResponse(await response.json(), target);
        if (rate !== null) { res.json({ rate, rateDate: localToday() }); return; }
      }
    } catch { /* fall through to the model */ }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) { res.status(503).json({ error: "查不到即時匯率。" }); return; }
    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await withModelFallback(model => ai.models.generateContent({
        model,
        contents: exchangeRatePrompt(source, target),
        config: { tools: [{ googleSearch: {} }] },
      }));
      const rate = extractExchangeRate(response.text);
      if (rate === null) { res.status(422).json({ error: "查不到即時匯率。" }); return; }
      res.json({ rate });
    } catch (error) {
      res.status(quotaStatusOf(error) ?? 502).json({ error: "查不到即時匯率。" });
    }
  });

  // Mounted from the shared module so the identical handler can be exercised by a
  // real HTTP test. Registered after express.json() — a body-reading route before
  // the parser silently sees an undefined body, which is exactly how this route
  // shipped 404-equivalent twice.
  registerPlaceCommerceRoute(app);
  // 「Ai 搜尋後推薦結果出現三個問用戶嗎」. See `nearbyRestaurantsLookup`.
  registerNearbyRestaurantsRoute(app);

  /**
   * One leg of a day: how you actually get from this place to the next one.
   *
   * Separate from /api/routes/estimate, which exists to buffer a fixed event and
   * asks for DRIVE only. That is fine for its purpose and wrong for this one:
   * South Korea publishes no Google driving or walking routes at all — verified
   * again today, 甘川文化村 → 海雲台 answers `{}` for DRIVE and for WALK, and
   * 4672 seconds for TRANSIT. A traveller told 「78 分鐘車程」 goes looking for a
   * taxi that will not come, so every answer here names the mode that produced
   * it, and a mode with no route says so rather than borrowing another's number.
   */
  /*
    The day's stops as one picture, composed by Google and relayed by us.

    「行程的地圖模式」. The browser never gets a Maps key: it asks this route for
    an image and this route is the only thing that knows the key — which is
    also why the bytes are proxied rather than a signed URL returned, since a
    URL would carry the key straight into an `img` tag.

    Only `markers`, `path` and the frame are forwarded, each rebuilt here
    rather than passed through, so a caller cannot turn this into an open relay
    for arbitrary Google requests on our key.
  */
  /*
    Where a `maps.app.goo.gl` link actually points.

    「我希望他可以即使輸入地址或是 google map 連結都可以帶入」 — and a shared pin is
    almost always the short form, which the browser cannot follow: the redirect
    is cross-origin and the final URL is not readable from a fetch there.

    Deliberately not a general URL expander. Only Google's own shorteners are
    followed, checked by `isExpandableMapsLink`, and only the final address is
    returned — never the body. An endpoint that fetches any URL a caller names
    is a server that can be pointed at a private network.
  */
  app.post("/api/links/expand-maps", async (req, res) => {
    const url = typeof req.body?.url === "string" ? req.body.url.trim() : "";
    if (!url || url.length > 500 || !isExpandableMapsLink(url)) {
      res.status(400).json({ error: "這不是 Google 地圖的短網址。" });
      return;
    }
    try {
      // HEAD first: the destination is in the response URL, and the page body
      // is several hundred kilobytes nobody here reads.
      const response = await fetch(url, { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(8_000) });
      // Checked explicitly rather than inferred from where it landed: a dead
      // short code stays on goo.gl and would fail the host test below for the
      // wrong reason, which is the kind of accident that stops being true.
      if (!response.ok) {
        res.status(404).json({ error: "這個連結已經失效了。" });
        return;
      }
      const expanded = response.url;
      if (!expanded || !/google\.[a-z.]+$/i.test(new URL(expanded).hostname)) {
        res.status(502).json({ error: "這個連結展不開，請改貼完整網址。" });
        return;
      }
      res.json({ url: expanded });
    } catch {
      res.status(502).json({ error: "這個連結展不開，請改貼完整網址。" });
    }
  });

  app.get("/api/maps/day", async (req, res) => {
    const apiKey = process.env.GOOGLE_MAPS_API_KEY;
    if (!apiKey) { res.status(503).json({ error: "地圖服務尚未設定。" }); return; }

    const size = typeof req.query.size === "string" && /^\d{2,4}x\d{2,4}$/.test(req.query.size)
      ? req.query.size : null;
    if (!size) { res.status(400).json({ error: "需要地圖尺寸。" }); return; }

    const asList = (value: unknown): string[] =>
      (Array.isArray(value) ? value : value === undefined ? [] : [value])
        .filter((entry): entry is string => typeof entry === "string" && entry.length > 0 && entry.length <= 4000);

    const markers = asList(req.query.markers).slice(0, 25);
    if (markers.length === 0) { res.status(400).json({ error: "需要至少一個地點。" }); return; }

    const upstream = new URLSearchParams();
    upstream.set("size", size);
    upstream.set("scale", req.query.scale === "1" ? "1" : "2");
    upstream.set("language", "zh-TW");
    for (const marker of markers) upstream.append("markers", marker);
    for (const path of asList(req.query.path).slice(0, 25)) upstream.append("path", path);
    upstream.set("key", apiKey);

    try {
      const response = await fetch(`https://maps.googleapis.com/maps/api/staticmap?${upstream.toString()}`, {
        signal: AbortSignal.timeout(15_000),
      });
      // Static Maps answers a refusal in plain text, which must never be sent
      // on as an image: the browser would show a broken picture and no reason.
      const contentType = response.headers.get("content-type") || "";
      if (!response.ok || !contentType.startsWith("image/")) {
        res.status(502).json({ error: "現在畫不出地圖，請稍後再試。" });
        return;
      }
      res.setHeader("Content-Type", contentType);
      // The same day drawn twice is the same picture, and every redraw is
      // billed. A day's plan does not change by the second.
      res.setHeader("Cache-Control", "public, max-age=3600");
      res.send(Buffer.from(await response.arrayBuffer()));
    } catch {
      res.status(502).json({ error: "現在畫不出地圖，請稍後再試。" });
    }
  });

  app.post("/api/routes/leg", async (req, res) => {
    const values = [req.body?.originLatitude, req.body?.originLongitude, req.body?.destinationLatitude, req.body?.destinationLongitude].map(Number);
    const [originLatitude, originLongitude, destinationLatitude, destinationLongitude] = values;
    const valid = values.every(Number.isFinite)
      && Math.abs(originLatitude) <= 90 && Math.abs(destinationLatitude) <= 90
      && Math.abs(originLongitude) <= 180 && Math.abs(destinationLongitude) <= 180;
    if (!valid) { res.status(400).json({ error: "需要出發與抵達的座標。" }); return; }

    const MODES = ["TRANSIT", "DRIVE", "WALK"] as const;
    const requested = MODES.includes(req.body?.mode) ? req.body.mode as typeof MODES[number] : "TRANSIT";
    const departureTime = typeof req.body?.departureTime === "string" && !Number.isNaN(Date.parse(req.body.departureTime))
      ? new Date(req.body.departureTime).toISOString()
      : undefined;

    const apiKey = process.env.GOOGLE_MAPS_API_KEY;
    if (!apiKey) { res.status(503).json({ error: "路線服務尚未設定。" }); return; }

    // A transit departure in the past is refused by the provider, and a trip
    // being planned is usually in the future — but not always, so the request
    // only carries a departure time when it is still ahead of now.
    const future = departureTime && Date.parse(departureTime) > Date.now() ? departureTime : undefined;

    try {
      const response = await billedFetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": apiKey,
          // The polyline is what a map draws. It was never asked for, so no
          // map could ever have shown the actual road — only a straight line
          // between two pins. Requested here because both the static map and
          // any later interactive one need exactly this field.
          "X-Goog-FieldMask": "routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline,routes.legs.steps.travelMode,routes.legs.steps.staticDuration,routes.legs.steps.transitDetails",
        },
        body: JSON.stringify({
          origin: { location: { latLng: { latitude: originLatitude, longitude: originLongitude } } },
          destination: { location: { latLng: { latitude: destinationLatitude, longitude: destinationLongitude } } },
          travelMode: requested,
          languageCode: "zh-TW",
          ...(requested === "TRANSIT" ? (future ? { departureTime: future } : {}) : {}),
          ...(requested === "DRIVE" ? { routingPreference: "TRAFFIC_AWARE" } : {}),
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) { res.status(502).json({ error: "路線服務暫時無法使用。" }); return; }

      const data = await response.json() as {
        routes?: Array<{
          distanceMeters?: number;
          duration?: string;
          polyline?: { encodedPolyline?: string };
          legs?: Array<{ steps?: Array<Record<string, any>> }>;
        }>;
      };
      const route = data.routes?.[0];
      const durationSeconds = route?.duration ? Number(String(route.duration).replace(/s$/, "")) : NaN;

      // An empty body is the provider saying "this mode does not exist here",
      // which is a fact the traveller needs, not an error to retry.
      if (!route || !Number.isFinite(durationSeconds)) {
        /*
          A second opinion, for the transit Google does not carry.

          「但能不能查大眾運輸的時間」 — and this empty body is exactly where that
          question lands: measured, the Routes API answers nothing at all for
          Japanese transit. Transitous does. Asked only here, only for transit,
          and only after Google has declined: it is community-run with no SLA,
          so it is the fallback and never the first call. See
          `transitousRouting`.
        */
        if (requested === "TRANSIT" && transitousEnabled()) {
          const fallback = await fetchTransitousLeg(
            { latitude: originLatitude, longitude: originLongitude },
            { latitude: destinationLatitude, longitude: destinationLongitude },
            future,
          );
          if (fallback) {
            res.json({
              mode: requested,
              available: true,
              durationSeconds: fallback.durationSeconds,
              steps: fallback.steps,
              // Named, because the card has to be able to say where this came
              // from — it is a different service with different coverage.
              source: "transitous",
            });
            return;
          }
        }
        res.json({ mode: requested, available: false });
        return;
      }

      const steps = (route.legs?.[0]?.steps || []).map(step => {
        const transit = step.transitDetails;
        const line = transit?.transitLine || {};
        const stops = transit?.stopDetails || {};
        return {
          travelMode: typeof step.travelMode === "string" ? step.travelMode : "WALK",
          durationSeconds: step.staticDuration ? Number(String(step.staticDuration).replace(/s$/, "")) : undefined,
          lineName: typeof line.nameShort === "string" ? line.nameShort : typeof line.name === "string" ? line.name : undefined,
          departureStop: typeof stops.departureStop?.name === "string" ? stops.departureStop.name : undefined,
          arrivalStop: typeof stops.arrivalStop?.name === "string" ? stops.arrivalStop.name : undefined,
          stopCount: typeof transit?.stopCount === "number" ? transit.stopCount : undefined,
        };
      }).filter(step => step.durationSeconds === undefined || step.durationSeconds > 0);

      res.json({
        mode: requested,
        available: true,
        durationSeconds,
        distanceMeters: typeof route.distanceMeters === "number" ? route.distanceMeters : undefined,
        // What a map draws between the two pins.
        encodedPolyline: typeof route.polyline?.encodedPolyline === "string" ? route.polyline.encodedPolyline : undefined,
        steps,
      });
    } catch { res.status(502).json({ error: "路線服務暫時無法使用。" }); }
  });

  app.post("/api/routes/estimate", async (req, res) => {
    const values = [req.body?.currentLatitude, req.body?.currentLongitude, req.body?.destinationLatitude, req.body?.destinationLongitude].map(Number);
    const [currentLatitude, currentLongitude, destinationLatitude, destinationLongitude] = values;
    const valid = Number.isFinite(currentLatitude) && currentLatitude >= -90 && currentLatitude <= 90 && Number.isFinite(currentLongitude) && currentLongitude >= -180 && currentLongitude <= 180 && Number.isFinite(destinationLatitude) && destinationLatitude >= -90 && destinationLatitude <= 90 && Number.isFinite(destinationLongitude) && destinationLongitude >= -180 && destinationLongitude <= 180;
    if (!valid) { res.status(400).json({ error: "Valid route coordinates are required." }); return; }
    const apiKey = process.env.GOOGLE_MAPS_API_KEY;
    if (!apiKey) { res.status(503).json({ error: "Routing service unavailable." }); return; }
    try {
      const response = await billedFetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": "routes.distanceMeters,routes.duration" },
        /*
          No `departureTime`. 「為什麼沒有辦法定位」 — the location was fine;
          this call had never once succeeded.

          It sent `new Date().toISOString()`, which is in the past by the time
          Google reads it, and Routes answers 「Timestamp must be set to a
          future time」 with a 400. Leaving it out means 「now」, which is what
          an estimate from where the traveller is standing means.

          `/api/routes/leg` already learned this — it has a `future` guard that
          drops a departure time that has passed. This endpoint never did, and
          that is the same shape as every other defect this week: one rule,
          honoured on one path.
        */
        body: JSON.stringify({ origin: { location: { latLng: { latitude: currentLatitude, longitude: currentLongitude } } }, destination: { location: { latLng: { latitude: destinationLatitude, longitude: destinationLongitude } } }, travelMode: "DRIVE", routingPreference: "TRAFFIC_AWARE" }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        // Logged, because the client is told only 「暫時無法計算路線」 and that
        // sentence hid a deterministic 400 for as long as this has existed.
        console.error("Routes estimate rejected:", response.status, await response.text().catch(() => ""));
        res.status(502).json({ error: "Routing provider unavailable." });
        return;
      }
      const data = await response.json() as { routes?: Array<{ distanceMeters?: number; duration?: string }> };
      const route = data.routes?.[0];
      const durationSeconds = route?.duration ? Number(route.duration.replace(/s$/, "")) : NaN;
      if (!route || typeof route.distanceMeters !== "number" || !Number.isFinite(durationSeconds) || durationSeconds < 0) { res.status(502).json({ error: "Routing provider returned no route." }); return; }
      res.json({ distanceMeters: route.distanceMeters, durationSeconds });
    } catch { res.status(502).json({ error: "Routing provider unavailable." }); }
  });

  /**
   * How long from the arrival airport to the hotel.
   *
   * One call rather than three from the browser: the client holds a hotel name
   * and an airport, not coordinates, and making it resolve both and then route
   * between them would be three round trips on a phone that has just landed.
   *
   * Everything is best effort. A hotel Google cannot place, or a pair with no
   * driving route, answers 200 with no duration — the itinerary still gets its
   * transfer card, just without a number on it. An error here would block a
   * booking from being saved at all, which is a far worse trade.
   */
  app.post("/api/stays/arrival-plan", async (req, res) => {
    const hotel = typeof req.body?.hotel === "string" ? req.body.hotel.trim() : "";
    const airport = typeof req.body?.airport === "string" ? req.body.airport.trim() : "";
    if (!hotel || hotel.length > 200) { res.status(400).json({ error: "需要住宿名稱。" }); return; }

    const apiKey = process.env.GOOGLE_MAPS_API_KEY;
    if (!apiKey) { res.json({}); return; }

    const place = async (query: string): Promise<{ latitude: number; longitude: number } | null> => {
      try {
        const response = await billedFetch("https://places.googleapis.com/v1/places:searchText", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": "places.location" },
          body: JSON.stringify({ textQuery: query, languageCode: "zh-TW", maxResultCount: 1 }),
          signal: AbortSignal.timeout(5_000),
        });
        if (!response.ok) return null;
        const data = await response.json() as { places?: Array<{ location?: { latitude?: number; longitude?: number } }> };
        const found = data.places?.[0]?.location;
        return typeof found?.latitude === "number" && typeof found.longitude === "number"
          ? { latitude: found.latitude, longitude: found.longitude }
          : null;
      } catch { return null; }
    };

    try {
      // Coordinates the caller already holds are used as given; the airport is
      // only looked up when they were not supplied.
      const airportPoint = Number.isFinite(Number(req.body?.airportLatitude)) && Number.isFinite(Number(req.body?.airportLongitude))
        ? { latitude: Number(req.body.airportLatitude), longitude: Number(req.body.airportLongitude) }
        : airport ? await place(airport) : null;
      const hotelPoint = await place(hotel);

      if (!hotelPoint) { res.json({}); return; }
      const base = { hotelLatitude: hotelPoint.latitude, hotelLongitude: hotelPoint.longitude };
      if (!airportPoint) { res.json(base); return; }

      // Both modes, because driving alone is not enough.
      //
      // South Korea restricts the export of mapping data, so Google returns no
      // driving or walking route anywhere in the country — Gimhae to a Haeundae
      // hotel answers 200 with an empty body. Transit does work there, and is
      // how most people leave an airport anyway. Asking for both in parallel
      // costs one round trip and makes the answer exist in Busan at all.
      const ask = async (travelMode: "DRIVE" | "TRANSIT") => {
        try {
          const routed = await billedFetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": "routes.distanceMeters,routes.duration" },
            body: JSON.stringify({
              origin: { location: { latLng: airportPoint } },
              destination: { location: { latLng: hotelPoint } },
              travelMode,
            }),
            signal: AbortSignal.timeout(8_000),
          });
          if (!routed.ok) return null;
          const data = await routed.json() as { routes?: Array<{ distanceMeters?: number; duration?: string }> };
          const route = data.routes?.[0];
          const seconds = route?.duration ? Number(route.duration.replace(/s$/, "")) : NaN;
          if (!Number.isFinite(seconds) || seconds <= 0) return null;
          return { travelSeconds: Math.round(seconds), distanceMeters: route?.distanceMeters, mode: travelMode };
        } catch { return null; }
      };

      const [driving, transit] = await Promise.all([ask("DRIVE"), ask("TRANSIT")]);
      // Driving when it exists: it is the simpler journey to describe and the
      // one a taxi from the terminal actually takes. Transit is the answer in
      // the places driving has none.
      const best = driving ?? transit;
      if (!best) { res.json(base); return; }

      res.json({ ...base, ...best });
    } catch {
      res.json({});
    }
  });

  app.post("/api/places/autocomplete", async (req, res) => {
    const query = typeof req.body?.query === "string" ? req.body.query.trim() : "";
    if (query.length < 2 || query.length > 160) { res.json({ suggestions: [] }); return; }
    const apiKey = process.env.GOOGLE_MAPS_API_KEY;
    if (!apiKey) { res.json({ suggestions: [] }); return; }
    try {
      const body: Record<string, unknown> = { input: query, languageCode: "zh-TW" };
      if (Number.isFinite(req.body?.latitude) && Number.isFinite(req.body?.longitude)) body.locationBias = { circle: { center: { latitude: Number(req.body.latitude), longitude: Number(req.body.longitude) }, radius: 50000 } };
      const response = await billedFetch("https://places.googleapis.com/v1/places:autocomplete", { method: "POST", headers: { "Content-Type": "application/json", "X-Goog-Api-Key": apiKey }, body: JSON.stringify(body), signal: AbortSignal.timeout(5_000) });
      if (!response.ok) { res.json({ suggestions: [] }); return; }
      const data = await response.json() as { suggestions?: Array<{ placePrediction?: { placeId?: string; types?: string[]; structuredFormat?: { mainText?: { text?: string }; secondaryText?: { text?: string } }; text?: { text?: string } } }> };
      /*
        `types` is forwarded because it is the 🏷️ tag, free.

        Autocomplete carries each prediction's types in this same response, on a
        SKU that costs $2.83/1000 with 10,000 free calls. The alternative is
        `primaryType` from Place Details, and that one field is what holds a
        details request on Pro ($17/1000) rather than Essentials ($5/1000).
        Scored over 50 real places, the free source agrees with or improves on
        `primaryType` 48 times; 大阪環球影城 is one of the improvements, since
        `amusement_center` reads as 「other」 and its types carry
        `amusement_park`.

        See `CATEGORY_PRECEDENCE` for why the array cannot be read positionally:
        Google does not return these in order of primacy, and the same place
        came back in two different orders.
      */
      res.json({ suggestions: (data.suggestions || []).flatMap(item => { const p = item.placePrediction; return p?.placeId && p.structuredFormat?.mainText?.text ? [{ placeId: p.placeId, primaryText: p.structuredFormat.mainText.text, secondaryText: p.structuredFormat.secondaryText?.text || p.text?.text, types: p.types }] : []; }) });
    } catch { res.json({ suggestions: [] }); }
  });

  app.post("/api/places/details", async (req, res) => {
    const placeId = typeof req.body?.placeId === "string" ? req.body.placeId.trim() : "";
    if (!placeId || !process.env.GOOGLE_MAPS_API_KEY) { res.status(404).json({ error: "Place details unavailable." }); return; }
    /*
      `primaryType` only when the caller has no cheaper source for the tag.

      It is the one Pro field left in this mask ($17/1000, 5,000 free); without
      it the request is Essentials ($5/1000, 10,000 free). A caller that came
      from an Autocomplete suggestion already holds that suggestion's `types`
      and says so by sending `needsCategory: false`.

      Default is to ask. An omitted flag means an older client or a path with no
      types at all, and a place silently tagged 「other」 is worse than a place
      that cost $17/1000 — 「other」 means 「asked, and there was no answer」,
      which is what stops the backfill ever asking again.
    */
    const needsCategory = req.body?.needsCategory !== false;
    try {
      const response = await billedFetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, { headers: { "X-Goog-Api-Key": process.env.GOOGLE_MAPS_API_KEY,/*
          No phone number and no website, deliberately.

          Google bills a Place Details request at the most expensive tier any
          field in the mask belongs to. `nationalPhoneNumber`, its
          international twin and `websiteUri` are Enterprise ($20/1000, 1,000
          free); without them this mask tops out at `primaryType`, which is Pro
          ($17/1000, 5,000 free) — and the three callers that only resolve a
          place never rendered either value.

          The stay sheet did show a dial and a website button. Both are now one
          tap further away, through the 「在地圖上查看」 link that was already on
          that card: `googleMapsUri` is Essentials, and Google's own page lists
          the number and the site. Founder's call, 2026-11-05.
        */
        "X-Goog-FieldMask": `id,displayName,formattedAddress,addressComponents,location,googleMapsUri${needsCategory ? ",primaryType" : ""}` }, signal: AbortSignal.timeout(5_000) });
      if (!response.ok) throw new Error("Place details failed");
      const data = await response.json() as { id?: string; displayName?: { text?: string }; formattedAddress?: string; location?: { latitude?: number; longitude?: number }; addressComponents?: Array<{ longText?: string; types?: string[] }>; googleMapsUri?: string; primaryType?: string };
      if (!data.displayName?.text || typeof data.location?.latitude !== "number" || typeof data.location.longitude !== "number") throw new Error("Incomplete place details");
      res.json({
        placeId: data.id || placeId,
        location: data.displayName.text,
        address: data.formattedAddress,
        latitude: data.location.latitude,
        longitude: data.location.longitude,
        country: data.addressComponents?.find(c => c.types?.includes("country"))?.longText,
        // Google's category enum, folded into the 🏷️ tag. See `placeCategory`.
        primaryType: data.primaryType,
        /*
          Which town this is, which Google has been sending all along.

          「這個我手動加入的景點」 — and it read 「日本・日本」, because the save took
          its city from the trip and the trip's city *was* the country. The
          address components were already in the field mask and already in this
          response body; only the country was ever read out of them.

          Tried widest-useful first: a ward or district says more to somebody
          standing in Tokyo than 「東京都」 does, and the prefecture is the last
          resort for a place in no town at all.
        */
        city: cityFromComponents(data.addressComponents),
        // The ward, which is what an area heading is named by. See
        // `districtFromComponents`.
        district: districtFromComponents(data.addressComponents),
        /*
          The way to the number: Google's own page for this place, which lists
          the phone and the website. Essentials, and the only contact route
          this endpoint now returns — see the field mask above for why.
        */
        mapsUri: data.googleMapsUri,
      });
    } catch { res.status(502).json({ error: "Place details unavailable." }); }
  });

  /*
    What Google already knows about a place.

    「這個你要基本查一些資訊 不能讓這個行程空白」. A screenshot that named a shop and
    said nothing else produced a saved place with a name and an empty space under
    it — and an empty space is indistinguishable from a bug.

    Everything here is a field Google returns about that exact place id: what kind
    of place it is, its own one-line description, its hours, its rating. Nothing
    is generated, because a plausible sentence about a restaurant nobody has
    checked is worse than a blank line.
  */
  app.post("/api/places/basics", async (req, res) => {
    const placeId = typeof req.body?.placeId === "string" ? req.body.placeId.trim() : "";
    if (!placeId || !process.env.GOOGLE_MAPS_API_KEY) { res.json({ basics: null }); return; }
    const cached = placeBasicsCache.get(placeId);
    if (cached && cached.expiresAt > Date.now()) { res.json({ basics: cached.value }); return; }
    try {
      // The language is asked for explicitly. Without it Google answers in the
      // place's own locale, so a Busan cafe comes back as 「Cafe」 and 「Monday:
      // 9:00 AM – 6:00 PM」 on a card the traveller reads in Chinese.
      const response = await billedFetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=zh-TW`, {
        headers: {
          "X-Goog-Api-Key": process.env.GOOGLE_MAPS_API_KEY,
          /*
            `primaryType` alongside `primaryTypeDisplayName`: the display name is
            localized prose（「義大利餐廳」,「藝術表演場館」）and reads differently in
            every language, while the type is a stable enum. 「每個收藏給個標籤🏷️
            景點、餐廳、等等」 needs a tag derived from the fact, not from parsing
            the sentence.
          */
          "X-Goog-FieldMask": "id,primaryType,primaryTypeDisplayName,editorialSummary,rating,userRatingCount,priceLevel,businessStatus,regularOpeningHours,websiteUri",
        },
        signal: AbortSignal.timeout(5_000),
      });
      if (!response.ok) { res.json({ basics: null }); return; }
      const data = await response.json() as {
        primaryType?: string;
        primaryTypeDisplayName?: { text?: string };
        editorialSummary?: { text?: string };
        rating?: number;
        userRatingCount?: number;
        priceLevel?: string;
        businessStatus?: string;
        regularOpeningHours?: { openNow?: boolean; weekdayDescriptions?: string[] };
        websiteUri?: string;
      };
      const basics = {
        kind: data.primaryTypeDisplayName?.text,
        primaryType: data.primaryType,
        summary: data.editorialSummary?.text,
        rating: typeof data.rating === "number" ? data.rating : undefined,
        ratingCount: typeof data.userRatingCount === "number" ? data.userRatingCount : undefined,
        priceLevel: data.priceLevel,
        businessStatus: data.businessStatus,
        openNow: data.regularOpeningHours?.openNow,
        weekdayHours: Array.isArray(data.regularOpeningHours?.weekdayDescriptions)
          ? data.regularOpeningHours?.weekdayDescriptions?.filter((line: unknown) => typeof line === "string")
          : undefined,
        website: data.websiteUri,
      };
      // A place Google knows nothing useful about is cached as nothing, so the
      // card does not ask again every time it opens.
      const value = Object.values(basics).some(entry => entry !== undefined) ? basics : null;
      placeBasicsCache.set(placeId, { expiresAt: Date.now() + 30 * 60_000, value });
      res.json({ basics: value });
    } catch {
      placeBasicsCache.set(placeId, { expiresAt: Date.now() + 60_000, value: null });
      res.json({ basics: null });
    }
  });

  /*
    The photo resource names for a place, from cache when we have them.

    This is the expensive half — a Places Details call — and the answer does
    not expire, so it is asked once per place per month rather than every time
    a signed URL dies. `null` means the lookup itself failed; an empty array
    means Google holds no photo, which is worth remembering briefly too.
  */
  const placePhotoNames = async (placeId: string) => {
    const cached = placePhotoNamesCache.get(placeId);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
    const detailsResponse = await billedFetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, { headers: { "X-Goog-Api-Key": process.env.GOOGLE_MAPS_API_KEY as string, "X-Goog-FieldMask": "id,photos" }, signal: AbortSignal.timeout(5_000) });
    if (!detailsResponse.ok) return null;
    const details = await detailsResponse.json() as { photos?: Array<{ name?: string; authorAttributions?: Array<{ displayName?: string; uri?: string }> }> };
    /*
      Up to six, because the card that opens a place shows a gallery. The
      extra cost is the media lookups, one per photo, so it is capped.
    */
    const names = (details.photos ?? [])
      .filter((photo): photo is { name: string; authorAttributions?: Array<{ displayName?: string; uri?: string }> } => typeof photo.name === "string" && Boolean(photo.name))
      .slice(0, 6)
      .map(photo => ({
        name: photo.name,
        attribution: photo.authorAttributions?.[0]
          ? { displayName: photo.authorAttributions[0].displayName, uri: photo.authorAttributions[0].uri }
          : undefined,
      }));
    placePhotoNamesCache.set(placeId, {
      // A place with no photo is unlikely to grow one in the next minute.
      expiresAt: Date.now() + (names.length === 0 ? 60_000 : PLACE_PHOTO_NAMES_TTL_MS),
      value: names,
    });
    return names;
  };

  const placePhotoMedia = async (photo: { name: string; attribution?: { displayName?: string; uri?: string } }) => {
    const mediaResponse = await billedFetch(`https://places.googleapis.com/v1/${photo.name}/media?maxWidthPx=720&maxHeightPx=720&skipHttpRedirect=true`, { headers: { "X-Goog-Api-Key": process.env.GOOGLE_MAPS_API_KEY as string }, signal: AbortSignal.timeout(5_000) });
    if (!mediaResponse.ok) return null;
    const media = await mediaResponse.json() as { photoUri?: string };
    if (!media.photoUri) return null;
    return { imageUrl: media.photoUri, attribution: photo.attribution };
  };

  /*
    The signed image URLs for a place, with the moment they stop being usable.

    The expiry is returned rather than kept private because the caller has to
    tell a browser how long it may reuse what we hand it, and "half an hour"
    is a lie when the URL behind it dies in two minutes.

    A resource name cached for a month can also go stale — a photo can be
    removed from a place. When every media lookup for cached names fails, the
    names are the suspect, so they are dropped and asked for once more. Without
    that, one removed photo would mean a month of blank cards: the long cache
    would keep answering with a name Google no longer honours.
  */
  const placePhotoUrls = async (placeId: string): Promise<{ photos: Array<{ imageUrl: string; attribution?: { displayName?: string; uri?: string } }>; expiresAt: number } | null> => {
    const cached = placePhotoCache.get(placeId);
    if (cached && cached.expiresAt > Date.now()) {
      return { photos: Array.isArray(cached.value) ? cached.value as Array<{ imageUrl: string }> : [], expiresAt: cached.expiresAt };
    }
    /*
      One lookup per place at a time. Ten cards for the same place rendering
      together used to be ten Details calls racing an empty cache; they now
      share the first one's answer. 「我們要盡量不要有多的呼叫量」.
    */
    const inFlight = placePhotoInFlight.get(placeId);
    if (inFlight) return inFlight;
    const lookup = (async () => {
      const namesWereCached = (placePhotoNamesCache.get(placeId)?.expiresAt ?? 0) > Date.now();
      let names = await placePhotoNames(placeId);
      if (names === null) return null;
      if (names.length === 0) {
        const expiresAt = Date.now() + 60_000;
        placePhotoCache.set(placeId, { expiresAt, value: [] });
        return { photos: [], expiresAt };
      }
      let resolved = (await Promise.all(names.map(placePhotoMedia))).filter(photo => photo !== null);
      if (resolved.length === 0 && namesWereCached) {
        placePhotoNamesCache.delete(placeId);
        names = await placePhotoNames(placeId);
        if (names === null || names.length === 0) return null;
        resolved = (await Promise.all(names.map(placePhotoMedia))).filter(photo => photo !== null);
      }
      const photos = resolved as Array<{ imageUrl: string; attribution?: { displayName?: string; uri?: string } }>;
      if (photos.length === 0) return null;
      const expiresAt = Date.now() + PLACE_PHOTO_URL_TTL_MS;
      placePhotoCache.set(placeId, { expiresAt, value: photos });
      return { photos, expiresAt };
    })();
    placePhotoInFlight.set(placeId, lookup);
    try { return await lookup; } finally { placePhotoInFlight.delete(placeId); }
  };

  /*
    A place's photo at an address that never expires.

    「我目前有發現行程表上與收藏上的地點 圖片都沒了」 came from storing Google's
    signed URL and reading it back weeks later. This is the address the app
    stores instead: it belongs to us, it is derived from the place id, and it
    redirects to whatever signed URL is currently valid. Nothing with an expiry
    is persisted, so a saved place cannot go blank with age — and because the
    redirect is shared by every device, one lookup serves all of them.
  */
  app.get("/api/places/photo/:placeId", async (req, res) => {
    const placeId = String(req.params.placeId || "").replace(/\.(jpg|jpeg|png|webp)$/i, "").trim();
    const index = Number.parseInt(String(req.query.i ?? "0"), 10);
    if (!placeId || !process.env.GOOGLE_MAPS_API_KEY) { res.status(404).end(); return; }
    try {
      const resolved = await placePhotoUrls(placeId);
      const photo = resolved?.photos[Number.isFinite(index) && index > 0 ? index : 0];
      if (!photo) { res.status(404).end(); return; }
      /*
        Never longer than the URL we are redirecting to actually lives.

        A fixed half hour was wrong: a URL resolved 49 minutes ago has one
        minute left, and granting thirty would let the browser keep following
        a redirect to a dead image for twenty-nine of them. The remaining life
        of the entry we just read is the only honest number, and when that is
        down to seconds the answer is not cacheable at all.
      */
      res.setHeader("Cache-Control", redirectCacheControl((resolved as { expiresAt: number }).expiresAt, Date.now()));
      res.redirect(302, photo.imageUrl);
    } catch { res.status(404).end(); }
  });

  app.post("/api/places/photo", async (req, res) => {
    const placeId = typeof req.body?.placeId === "string" ? req.body.placeId.trim() : "";
    if (!placeId || !process.env.GOOGLE_MAPS_API_KEY) { res.json({ photo: null }); return; }
    /*
      One resolver, shared with the redirect route above. This handler used to
      hold a second copy of the Details-then-media sequence, and a rule with
      two homes is a rule with two answers.

      What a caller gets back is unchanged: `photo` plus `photos`, with the
      signed URLs. The gallery needs the real URLs and their attribution; only
      the thumbnail path now prefers the stable address.
    */
    try {
      const resolved = await placePhotoUrls(placeId);
      const photos = resolved?.photos ?? [];
      if (photos.length === 0) { res.json({ photo: null, photos: [] }); return; }
      res.json({ photo: photos[0], photos });
    } catch { placePhotoCache.set(placeId, { expiresAt: Date.now() + 60_000, value: [] }); res.json({ photo: null, photos: [] }); }
  });

  app.post("/api/places/resolve", async (req, res) => {
    const query = typeof req.body?.query === "string" ? req.body.query.trim() : "";
    const country = typeof req.body?.country === "string" ? req.body.country.trim() : "";
    if (!query || query.length > 160) { res.status(400).json({ error: "A valid place is required." }); return; }
    try {
      const apiKey = process.env.GOOGLE_MAPS_API_KEY;
      if (apiKey) {
        const googleResponse = await billedFetch("https://places.googleapis.com/v1/places:searchText", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": apiKey,
            /*
              `places.primaryType` rides along on a request already being made.

              「每個收藏給個標籤🏷️景點、餐廳、等等」 — the alternative was a Place
              Details call per saved place, which for one collection of 53 is
              53 billable lookups to print one word each. This costs nothing
              extra: the field is in the same Pro tier as `addressComponents`,
              which this mask already asks for.
            */
            "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.location,places.addressComponents,places.photos,places.primaryType",
          },
          body: JSON.stringify({ textQuery: query, languageCode: "zh-TW", maxResultCount: 5 }),
          signal: AbortSignal.timeout(5_000),
        });
        if (googleResponse.ok) {
          const googleData = await googleResponse.json() as {
            places?: Array<{
              id?: string;
              displayName?: { text?: string };
              primaryType?: string;
              formattedAddress?: string;
              location?: { latitude?: number; longitude?: number };
              addressComponents?: Array<{ longText?: string; shortText?: string; types?: string[] }>;
              photos?: Array<{ name?: string }>;
            }>;
          };
          const countryNeedles = country ? [country, /korea|韓國|韩国/i.test(country) ? "대한민국" : "", /japan|日本/i.test(country) ? "日本" : ""].filter(Boolean) : [];
          const candidates = (googleData.places || []).filter(place => typeof place.id === "string" && typeof place.displayName?.text === "string" && typeof place.location?.latitude === "number" && typeof place.location?.longitude === "number");
          const ranked = candidates
            .map(place => {
              const text = `${place.displayName?.text || ""} ${place.formattedAddress || ""} ${(place.addressComponents || []).map(component => `${component.longText || ""} ${component.shortText || ""}`).join(" ")}`.toLowerCase();
              const name = (place.displayName?.text || "").toLowerCase();
              const queryParts = query.split(/\s+/).filter(Boolean).map(part => part.toLowerCase());
              const nameScore = queryParts.reduce((score, part) => score + (name.includes(part) ? 4 : 0), 0);
              const countryScore = countryNeedles.some(needle => text.includes(needle.toLowerCase())) ? 6 : 0;
              return { place, score: nameScore + countryScore };
            })
            .sort((a, b) => b.score - a.score);
          const selected = ranked[0]?.place;
          if (selected) {
            const countryComponent = selected.addressComponents?.find(component => component.types?.includes("country"));
            res.json({
              placeId: selected.id,
              resolvedPlaceName: selected.displayName?.text,
              address: selected.formattedAddress,
              latitude: selected.location?.latitude,
              longitude: selected.location?.longitude,
              country: countryComponent?.longText || country,
              // The town, so a saved place knows more than which country it is
              // in. See `cityFromComponents`.
              city: cityFromComponents(selected.addressComponents),
              district: districtFromComponents(selected.addressComponents),
              /*
                The ISO code, which was always being fetched and thrown away.

                `addressComponents` has been in the field mask all along;
                only `longText` was read out. The code is what decides which
                map app a place opens in, and deciding that from a country
                *name* means maintaining a synonym table across 韓國 / 한국 /
                South Korea — a list nobody finishes.
              */
              countryCode: countryComponent?.shortText || undefined,
              photoAvailable: Array.isArray(selected.photos) && selected.photos.length > 0,
              // Google's stable category enum, folded into a tag by `placeCategory`.
              primaryType: selected.primaryType,
            });
            return;
          }
        }
      }
      const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
      url.searchParams.set("name", query); url.searchParams.set("count", "1"); url.searchParams.set("language", "zh"); url.searchParams.set("format", "json");
      const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
      if (!response.ok) throw new Error("Place geocoding failed");
      const data = await response.json() as { results?: Array<{ id?: number; name?: string; latitude?: number; longitude?: number; country?: string; country_code?: string; admin1?: string }> };
      let place = data.results?.[0];
      if (place && country && /korea|韓國|韩国/i.test(country) && place.country_code !== 'KR') place = undefined;
      if (!place && country && /korea|韓國|韩国/i.test(country)) {
        const fallback = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=kr&q=${encodeURIComponent(query)}`, { headers: { 'User-Agent': 'Trippie/1.0' }, signal: AbortSignal.timeout(5_000) });
        const results = await fallback.json() as Array<{ lat?: string; lon?: string; display_name?: string }>;
        const match = results[0];
        if (match && Number.isFinite(Number(match.lat)) && Number.isFinite(Number(match.lon))) { res.json({ address: match.display_name, latitude: Number(match.lat), longitude: Number(match.lon), country: country }); return; }
      }
      if (!place || typeof place.latitude !== "number" || typeof place.longitude !== "number") { res.status(404).json({ error: "Place could not be resolved." }); return; }
      res.json({ placeId: place.id ? String(place.id) : undefined, address: [place.name, place.admin1, place.country].filter(Boolean).join(", "), latitude: place.latitude, longitude: place.longitude, country: place.country, countryCode: place.country_code || undefined });
    } catch (error) { console.error("Place resolve failed:", error); res.status(502).json({ error: "Place service unavailable." }); }
  });

  app.post("/api/travel-rules/research", async (req, res) => {
    const destination = typeof req.body?.destination === "string" ? req.body.destination.trim() : "";
    const tripId = typeof req.body?.tripId === "string" ? req.body.tripId.trim() : undefined;
    const passportCountryCode = typeof req.body?.passportCountryCode === "string" ? req.body.passportCountryCode.trim().toUpperCase() : undefined;
    const startDate = typeof req.body?.startDate === "string" ? req.body.startDate.trim() : "";
    const endDate = typeof req.body?.endDate === "string" ? req.body.endDate.trim() : "";
    const residenceCountryCode = typeof req.body?.residenceCountryCode === "string" ? req.body.residenceCountryCode.trim().toUpperCase() : undefined;
    if (!destination) { res.status(400).json({ error: "A destination is required." }); return; }
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) { res.status(503).json({ error: "入境規定查詢尚未設定，請聯絡管理者。" }); return; }
    const fetchedAt = new Date().toISOString();
    try {
      const ai = new GoogleGenAI({ apiKey });
      /** One schema, used by the first answer and by the official-page correction. */
      const RESEARCH_SCHEMA = {
            type: Type.OBJECT,
            properties: {
              entry: { type: Type.OBJECT, properties: { summary: { type: Type.STRING }, actionableItems: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { actionType: { type: Type.STRING, enum: ['visa_or_eta', 'passport_validity', 'health_declaration', 'customs_declaration', 'arrival_form', 'required_documents', 'onward_travel', 'other'] }, necessity: { type: Type.STRING, enum: ['required', 'recommended', 'optional'] }, title: { type: Type.STRING }, points: { type: Type.ARRAY, items: { type: Type.STRING } }, description: { type: Type.STRING }, timingText: { type: Type.STRING }, source: { type: Type.OBJECT, properties: { title: { type: Type.STRING }, url: { type: Type.STRING }, publisher: { type: Type.STRING } } } }, required: ['actionType', 'necessity', 'title'] } }, sources: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { title: { type: Type.STRING }, url: { type: Type.STRING }, publisher: { type: Type.STRING } } } } } },
              taxRefund: { type: Type.OBJECT, properties: { summary: { type: Type.STRING }, merchantRequirements: { type: Type.ARRAY, items: { type: Type.STRING } }, documentRequirements: { type: Type.ARRAY, items: { type: Type.STRING } }, processNotes: { type: Type.ARRAY, items: { type: Type.STRING } }, numericRule: { type: Type.OBJECT, properties: { currency: { type: Type.STRING }, minSpend: { type: Type.NUMBER }, thresholdScope: { type: Type.STRING, enum: ['per_transaction', 'per_receipt', 'same_day_same_merchant', 'same_merchant', 'unknown'] }, refundMethod: { type: Type.OBJECT, properties: { type: { type: Type.STRING, enum: ['rate', 'not_calculable'] }, rate: { type: Type.NUMBER } }, required: ['type'] }, eligibleCategories: { type: Type.ARRAY, items: { type: Type.STRING } }, excludedCategories: { type: Type.ARRAY, items: { type: Type.STRING } } }, required: ['currency', 'minSpend', 'thresholdScope', 'refundMethod'] }, disclaimer: { type: Type.STRING }, sources: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { title: { type: Type.STRING }, url: { type: Type.STRING }, publisher: { type: Type.STRING } } } } } },
            },
            required: ["entry", "taxRefund"],
          };
      let researchMode: "grounded" | "model_knowledge" = "grounded";
      /** True once an official page has been read and applied to the answer. */
      let officialPageVerified = false;
      let response;
      const generateResearch = (model: string, grounded: boolean) => ai.models.generateContent({
        model,
        contents: `${factsPreamble({ hasUserText: false, interfaceLanguage: interfaceLanguageOf(req) })}研究目前旅遊規定：目的地 ${destination}；旅程日期 ${startDate || "未知"} 至 ${endDate || "未知"}；使用護照國籍 countryCode ${passportCountryCode || "未知"}；居住地 ${residenceCountryCode || "未知"}。你的訓練資料可能已經過期，規定會延長、取消或改變。絕對不要從一條你記得的、已到期的規定推測現在的狀態——例如「某豁免 2024 年底到期，所以現在可能已恢復」這種寫法一律禁止，那是猜測不是查證。每一項的現況都必須來自這次搜尋到的官方來源；每一項的第一句必須是旅客的結論或動作，用肯定句寫（例如「台灣護照免簽證，可停留 90 天」「出發前線上填寫 Visit Japan Web，取得 QR Code」），不要用「請自行查詢」「建議確認」當第一句 —— 旅客打開這個 app 就是為了不用自己查。只有在這次搜尋真的找不到任何官方說法時，才寫「查無官方說明，出發前請至官方網站確認」並附官方網址。不要用「可能」「預計」「屆時」等字眼把不確定丟給旅客。每一項的說明一律用 points：**最多 3 句**，一句一件事，每句盡量不超過 25 字，直接寫旅客要做什麼或要知道的關鍵事實，不要寫成一整段。寫不下的背景、沿革、原因一律刪掉，只留旅客要行動或要記住的部分。旅客是在手機上掃清單，整段文字會被跳過，必要和建議就一起被跳過了。不要用 description 欄位。規定之間若有連動關係（例如免申請電子許可就必須改填紙本表單），要獨立成一個 point 講明白。某項手續若有官方線上系統可以事先辦理，一定要指名那個系統、附官方網址、並寫出可以開始填的時間（例如抵達前幾天），不要只說「在飛機上填紙本」——旅客有權知道可以先在家裡用手機填完。請只依可追溯的官方移民、海關、稅務、官方旅遊或機場來源整理入境/簽證與購物退稅。護照國籍不等於居住地。每個 actionable item 都要標 necessity：required 代表不做就無法入境或會被要求補件；recommended 代表能加速或省麻煩但不做也進得去；optional 代表只在特定情況才需要。不要把建議事項標成 required——旅客會照這個排出發前的優先順序。每個入境 actionable item 必須有且只有一個 actionType：visa_or_eta、passport_validity、health_declaration、customs_declaration、arrival_form、required_documents、onward_travel 或 other。相同 actionType 只產生一個 canonical action。若退稅規則有官方且可計算的數值，除 user-facing guidance 外回傳 taxRefund.numericRule，且只使用 thresholdScope per_transaction；提供 currency、minSpend 與 refundMethod { type: rate, rate }，無法安全計算時使用 refundMethod { type: not_calculable }。rate 必須是旅客「實際拿得回來的比例」，不是增值稅率——代辦手續費會吃掉一部分，直接拿稅率當退稅率會高估旅客能拿到的錢。這個數字是概估，不需要精準：知道實收區間就取偏保守的一端（例如實收 6%～8% 就填 0.06），並在 summary 寫明是概估與區間。只有在連大概能拿回多少都說不出來時，才用 not_calculable。不要自行決定 numericCalculationAvailable。model_knowledge fallback 可提供 guidance，但不得提供可信 numericRule。每個 grounded source URL 必須來自 Google Search grounding 結果，不可捏造。給使用者看的每一個欄位（title、description、timingText、summary、guidance 等）都要用這段提示開頭所指定的語言，來源是其他語言的官網時要翻譯，不要照抄原文。`,
        config: {
          ...(grounded ? { tools: [{ googleSearch: {} }] } : {}),
          responseMimeType: "application/json",
          responseSchema: RESEARCH_SCHEMA,
        },
      });
      /**
       * The free tier meters per model per day, so one model running out is not
       * the service running out — it is the reason to ask the next one. Both
       * attempts used to name the same model, which meant the grounded call and
       * its own fallback failed for the identical reason and the traveller was
       * told 「Travel rules research is unavailable.」 with nothing else. Same
       * order as INTAKE_MODELS, for the same reason.
       */
      const RESEARCH_MODELS = [
        "gemini-3-flash-preview",
        "gemini-3.5-flash",
        "gemini-3.5-flash-lite",
        "gemini-3.1-flash-lite",
      ];
      const isQuotaError = (error: any): boolean =>
        (error?.status ?? error?.response?.status) === 429
        || error?.code === "RESOURCE_EXHAUSTED"
        || String(error?.message || "").includes("RESOURCE_EXHAUSTED");

      let everyModelOutOfQuota = true;
      let lastError: unknown;
      for (const model of RESEARCH_MODELS) {
        // Grounded first on every model: a cited answer from a smaller model
        // beats an uncited one from a larger.
        for (const grounded of [true, false]) {
          try {
            response = await generateResearch(model, grounded);
            researchMode = grounded ? "grounded" : "model_knowledge";
            everyModelOutOfQuota = false;
            break;
          } catch (error) {
            lastError = error;
            if (isQuotaError(error)) continue;
            everyModelOutOfQuota = false;
            // A grounded call can fail for reasons the plain one will not —
            // search is not available on every model. Anything else is a real
            // failure and must not be hidden behind a quota message.
            if (grounded) continue;
            throw error;
          }
        }
        if (response) break;
      }

      if (!response) {
        if (everyModelOutOfQuota) {
          console.warn("[travel-rules] every model out of quota");
          res.status(429).json({ error: "今日 AI 查詢額度已用完，明天會恢復。你仍可以手動建立入境待辦。" });
          return;
        }
        throw lastError;
      }
      const raw = response.text?.trim();
      if (!raw) { res.status(502).json({ error: "入境規定查詢沒有回傳內容，請稍後再試一次。" }); return; }
      const parsed = JSON.parse(raw) as Record<string, any>;
      const groundedUrls = new Set<string>(((response as any).candidates?.[0]?.groundingMetadata?.groundingChunks || []).map((chunk: any) => chunk.web?.uri).filter((url: unknown): url is string => typeof url === "string"));
      const safeSource = (source: any) => source && typeof source.title === "string" && typeof source.url === "string" && /^https?:\/\//i.test(source.url) && groundedUrls.has(source.url) ? { title: source.title.trim(), url: source.url, publisher: typeof source.publisher === "string" ? source.publisher.trim() || undefined : undefined } : undefined;
      const sources = (items: any) => Array.isArray(items) ? items.map(safeSource).filter(Boolean) : [];
      const actionTypes = new Set(["visa_or_eta", "passport_validity", "health_declaration", "customs_declaration", "arrival_form", "required_documents", "onward_travel", "other"]);
      const seenActionTypes = new Set<string>();
      const necessities = new Set(["required", "recommended", "optional"]);
      const actions = Array.isArray(parsed.entry?.actionableItems) ? parsed.entry.actionableItems.map((action: any) => ({ actionType: actionTypes.has(action?.actionType) ? action.actionType : "other", necessity: necessities.has(action?.necessity) ? action.necessity : "recommended", title: typeof action?.title === "string" ? action.title.trim() : "", points: Array.isArray(action?.points) ? action.points.filter((point: unknown) => typeof point === "string" && point.trim()).map((point: string) => point.trim()).slice(0, 6) : undefined, description: typeof action?.description === "string" ? action.description.trim() || undefined : undefined, timingText: typeof action?.timingText === "string" ? action.timingText.trim() || undefined : undefined, source: safeSource(action?.source) })).filter((action: any) => {
        if (!action.title) return false;
        if (action.actionType === "other") return true;
        if (seenActionTypes.has(action.actionType)) return false;
        seenActionTypes.add(action.actionType);
        return true;
      }) : [];
      /*
        Read the official pages the answer points at, where search could not.

        Google Search grounding has its own quota, and on the day before this
        trip every model answered 429 to it. The lookup fell back to memory and
        wrote 「無法確認現況」 against K-ETA — while Korea's own notice board had
        said since 2025-12-23 that the exemption runs to 2026-12-31. 「這是不專業
        的回答」. The page was one request away, and it costs no quota to read.

        Strictly additive: any failure leaves the first answer exactly as it was.
      */
      if (researchMode !== "grounded") {
        const urls = officialUrlsFromAnswer(parsed, 3);
        const pages: string[] = [];
        for (const url of urls) {
          try {
            const page = await fetch(url, {
              redirect: "follow",
              headers: { "user-agent": "Mozilla/5.0 (compatible; Trippie/1.0)" },
              signal: AbortSignal.timeout(12000),
            });
            if (!page.ok) continue;
            const text = extractReadableText(await page.text());
            if (text.length > 200) pages.push(`【${url}】\n${text}`);
          } catch {
            // An unreachable page is simply not evidence; the answer stands.
          }
        }
        if (pages.length) {
          try {
            const verified = await withModelFallback(model => ai.models.generateContent({
              model,
              contents: `${factsPreamble({ hasUserText: false, interfaceLanguage: interfaceLanguageOf(req) })}下面是官方網站的實際內容，請用它修正這份入境與退稅整理。只要官方內容講得出現況，就不准再寫「無法確認現況」——直接寫清楚現在的規定、適用到什麼時候。官方內容沒提到的項目保持原樣。\n\n【目前的整理】\n${JSON.stringify(parsed)}\n\n【官方網站內容】\n${pages.join("\n\n")}`,
              config: { responseMimeType: "application/json", responseSchema: RESEARCH_SCHEMA },
            }));
            const corrected = JSON.parse(verified.text?.trim() || "null");
            if (corrected && typeof corrected === "object" && corrected.entry) {
              Object.assign(parsed, corrected);
              officialPageVerified = true;
            }
          } catch {
            // Verification is a bonus, never a gate.
          }
        }
      }

      const groundedSources = sources(parsed.taxRefund?.sources);
      const numericRule = normalizeNumericRule(parsed.taxRefund?.numericRule, researchMode === "grounded" && groundedSources.length > 0);
      const numericRuleSource = numericRule ? researchMode : undefined;
      const numericCalculationAvailable = Boolean(numericRule);
      res.json({ travelRules: { context: { tripId, destination, passportCountryCode, residenceCountryCode, residenceStatus: residenceCountryCode ? "known" : "unknown", startDate, endDate }, destination, passportCountryCode, residenceStatus: residenceCountryCode ? "known" : "unknown", entry: { guidance: typeof parsed.entry?.summary === "string" ? parsed.entry.summary : "", summary: typeof parsed.entry?.summary === "string" ? parsed.entry.summary : "", actionableItems: actions, sources: researchMode === "grounded" ? sources(parsed.entry?.sources) : [], fetchedAt }, taxRefund: { guidance: typeof parsed.taxRefund?.summary === "string" ? parsed.taxRefund.summary : "", summary: typeof parsed.taxRefund?.summary === "string" ? parsed.taxRefund.summary : "", merchantRequirements: Array.isArray(parsed.taxRefund?.merchantRequirements) ? parsed.taxRefund.merchantRequirements : [], documentRequirements: Array.isArray(parsed.taxRefund?.documentRequirements) ? parsed.taxRefund.documentRequirements : [], processNotes: Array.isArray(parsed.taxRefund?.processNotes) ? parsed.taxRefund.processNotes : [], numericRule, numericRuleSource, sources: researchMode === "grounded" ? groundedSources : [], fetchedAt, numericCalculationAvailable, disclaimer: typeof parsed.taxRefund?.disclaimer === "string" ? parsed.taxRefund.disclaimer : "退稅資訊僅供行前參考，資格仍取決於居住地與官方規定。" }, generatedAt: fetchedAt, source: "AI_PREPARATION", researchMode, disclaimer: researchMode === "grounded" ? "資料來自搜尋研究結果，請於出發前向官方來源確認。" : officialPageVerified ? "已比對官方網站內容整理，仍建議出發前再確認一次。" : "此為 AI 行前整理，未經即時官方來源驗證，請於出發前再次確認最新規定。" } });
    } catch (error) {
      // Silent before: the traveller got one English sentence and we got
      // nothing, so a quota limit and a real bug looked identical.
      console.warn("[travel-rules] research failed", error instanceof Error ? error.message : error);
      res.status(502).json({ error: "入境規定查詢暫時無法使用，請稍後再試一次。" });
    }
  });

  app.post("/api/community/post-slices", async (req, res) => {
    const postId = typeof req.body?.postId === "string" ? req.body.postId.trim() : "";
    const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
    const content = typeof req.body?.content === "string" ? req.body.content.trim() : "";
    const country = typeof req.body?.country === "string" ? req.body.country.trim() : "";
    const city = typeof req.body?.city === "string" ? req.body.city.trim() : "";
    if (!postId || !title || content.length < 10 || !country || !city) { res.status(400).json({ error: "貼文內容不足，無法分析。" }); return; }
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) { res.status(503).json({ error: "AI 分析目前無法使用。" }); return; }
    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({ model: "gemini-3-flash-preview", contents: `${factsPreamble({ interfaceLanguage: interfaceLanguageOf(req) })}從這篇旅行貼文找出可重複使用的旅行實體，並在每個實體底下整理具體、可執行的作者經驗或建議。不要一個句子切成一個 slice；把同一個地點的經驗放在同一個 slice。只保留 place、food、hotel、activity、transport、tip；排除「很好玩」等無法行動的一般 filler。不要捏造 placeId、address、座標。貼文標題：${title}\n貼文內容：${content}\n地點：${country}・${city}\n只回傳 JSON。`, config: { responseMimeType: "application/json", responseSchema: { type: Type.OBJECT, properties: { slices: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { type: { type: Type.STRING, enum: ['place', 'food', 'hotel', 'activity', 'transport', 'tip'] }, title: { type: Type.STRING }, summary: { type: Type.STRING }, placeName: { type: Type.STRING }, sourceText: { type: Type.STRING }, notes: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { type: { type: Type.STRING, enum: ['recommendation', 'warning', 'timing', 'queue', 'packing', 'facility', 'price', 'order', 'transport', 'practical', 'other'] }, text: { type: Type.STRING }, sourceText: { type: Type.STRING } }, required: ['type', 'text'] } } }, required: ['type', 'title', 'notes'] } } }, required: ['slices'] } } });
      const parsed = JSON.parse(response.text?.trim() || '{"slices":[]}');
      const slices = Array.isArray(parsed.slices) ? parsed.slices.map((slice: any) => ({ type: slice.type, title: typeof slice.title === 'string' ? slice.title.trim() : '', summary: typeof slice.summary === 'string' ? slice.summary.trim() || undefined : undefined, placeName: typeof slice.placeName === 'string' ? slice.placeName.trim() || undefined : undefined, sourceText: typeof slice.sourceText === 'string' ? slice.sourceText.trim() || undefined : undefined, notes: Array.isArray(slice.notes) ? slice.notes.map((note: any) => ({ type: note.type, text: typeof note.text === 'string' ? note.text.trim() : '', sourceText: typeof note.sourceText === 'string' ? note.sourceText.trim() || undefined : undefined })).filter((note: any) => note.text && ['recommendation', 'warning', 'timing', 'queue', 'packing', 'facility', 'price', 'order', 'transport', 'practical', 'other'].includes(note.type)) : [] })).filter((slice: any) => slice.title && ['place', 'food', 'hotel', 'activity', 'transport', 'tip'].includes(slice.type) && slice.notes.length > 0) : [];
      console.info('Community post slicing result', { postId, success: true, sliceCount: slices.length });
      res.json({ slices });
    } catch { console.warn('Community post slicing failed', { postId }); res.status(502).json({ error: "AI 分析目前無法使用。" }); }
  });

  /**
   * Real shops for a search phrase.
   *
   * The model proposes what kind of place to look for; the names, addresses
   * and links come from Google Places. A language model asked for shop names
   * produces plausible ones, and a traveller who walks to an address that was
   * never there has been failed worse than by no recommendation at all.
   */
  /**
   * Which eligible to-dos are one job for one person.
   *
   * The model groups, titles and explains — nothing else. It is never asked
   * whether a task needs a human, because misreading a free lookup as paid
   * errand work is invisible to the reader. The client checks every id against
   * the real checklist and falls back to its own arithmetic when this route is
   * unavailable, which on a spent quota it routinely is.
   */
  app.post("/api/service-bundles", async (req, res) => {
    const tasks: Array<{ id: string; name: string }> = Array.isArray(req.body?.tasks)
      ? req.body.tasks
          .filter((task: any) => typeof task?.id === "string" && typeof task?.name === "string" && task.name.trim())
          .slice(0, 20)
      : [];
    const destination = typeof req.body?.destination === "string" ? req.body.destination.trim() : "";
    if (tasks.length < 2) {
      res.json({ bundles: [] });
      return;
    }
    const apiKey = process.env.GEMINI_API_KEY;
    // The client groups the tasks itself, so no key simply means no nicer title.
    if (!apiKey) {
      res.json({ bundles: [] });
      return;
    }

    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await withModelFallback(model => ai.models.generateContent({
        model,
        contents: `以下是一位旅人的待辦事項，他想把可以交給同一個人處理的項目合併成一份協助需求。請判斷哪些項目屬於同一件事（同一個場所、同一個活動主題、同一種需要的能力、或有先後關係），並給每一組一個簡短標題與一句理由。\n只因為屬於同一趟旅行就合併是錯的（例如「東京餐廳預約」和「大阪遺失行李處理」不該合併）。合不起來就不要輸出那一組。\n只能使用下列 id，不可以發明新的 id、不可以修改項目文字、不可以回傳網址、價格、預約狀態或完成狀態。\n目的地：${destination || "未指定"}\n待辦：${JSON.stringify(tasks)}\n只回傳 JSON。`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              bundles: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    suggestedTitle: { type: Type.STRING },
                    taskIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                    reason: { type: Type.STRING },
                  },
                  required: ["suggestedTitle", "taskIds"],
                },
              },
            },
            required: ["bundles"],
          },
        },
      }));
      const parsed = JSON.parse(response.text?.trim() || '{"bundles":[]}');
      const known = new Set(tasks.map((task) => task.id));
      const bundles = (Array.isArray(parsed.bundles) ? parsed.bundles : [])
        .map((bundle: any, index: number) => ({
          id: `ai-${index + 1}`,
          suggestedTitle: typeof bundle?.suggestedTitle === "string" ? bundle.suggestedTitle.trim() : "",
          // Checked here as well as on the client: an invented id would become
          // a blank line in a request a person is meant to act on.
          taskIds: Array.isArray(bundle?.taskIds)
            ? bundle.taskIds.filter((id: unknown) => typeof id === "string" && known.has(id))
            : [],
          reason: typeof bundle?.reason === "string" ? bundle.reason.trim() || undefined : undefined,
        }))
        .filter((bundle: any) => bundle.suggestedTitle && bundle.taskIds.length > 1);
      res.json({ bundles });
    } catch (error: any) {
      const status = error?.status ?? error?.response?.status;
      const exhausted = error?.code === "RESOURCE_EXHAUSTED" || error?.message?.includes("RESOURCE_EXHAUSTED");
      console.warn("Service bundle suggestion failed", { exhausted: Boolean(exhausted || status === 429) });
      // The client groups the tasks itself when this fails, so an error here
      // costs a nicer title, not the feature.
      res.status(502).json({ error: "Bundle suggestion is unavailable." });
    }
  });

  app.post("/api/places/suggest", async (req, res) => {
    const queries: string[] = Array.isArray(req.body?.queries)
      ? req.body.queries.filter((query: unknown) => typeof query === "string" && query.trim()).slice(0, 6)
      : [];
    const apiKey = process.env.GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
      res.status(503).json({ error: "Place lookup is not configured." });
      return;
    }
    if (!queries.length) {
      res.status(400).json({ error: "At least one query is required." });
      return;
    }

    try {
      const groups = await Promise.all(queries.map(async (query) => {
        const response = await billedFetch("https://places.googleapis.com/v1/places:searchText", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": apiKey,
            // websiteUri is what turns "預約橫濱 Snova" into a booking page rather than
            // a pin: the venue's own site, as the map service holds it, never a URL
            // a model wrote.
            "X-Goog-FieldMask": "places.displayName,places.formattedAddress,places.rating,places.googleMapsUri,places.websiteUri",
          },
          body: JSON.stringify({ textQuery: query.trim(), languageCode: "zh-TW", maxResultCount: 3 }),
        });
        if (!response.ok) return { query: query.trim(), places: [] };
        const payload = await response.json() as { places?: Array<Record<string, any>> };
        return {
          query: query.trim(),
          places: (payload.places ?? []).map((place) => ({
            name: place.displayName?.text ?? "",
            address: place.formattedAddress ?? "",
            rating: typeof place.rating === "number" ? place.rating : undefined,
            mapsUrl: place.googleMapsUri ?? "",
            websiteUrl: place.websiteUri ?? undefined,
          })).filter((place) => place.name && place.mapsUrl),
        };
      }));
      res.json({ groups: groups.filter((group) => group.places.length) });
    } catch (error) {
      console.error("Place suggestion request failed:", error);
      res.status(502).json({ error: "Place lookup is unavailable." });
    }
  });

  /**
   * Plans, not places.
   *
   * 「想滑雪」 asked from inside a Busan trip is a decision problem: which
   * option fits this trip, is it realistic from here, one day or two, what will
   * it cost. The older suggestion route answers with things to pack, which is
   * why this is a separate endpoint rather than another field on that one.
   *
   * Each layer owns what it can prove:
   *   - the map service owns the venue's identity, address and coordinates
   *   - the routing service owns travel time, so 交通負擔 is measured
   *   - grounded search owns opening periods, prices and booking requirements
   *   - the model owns synthesis alone: why this suits, what it costs the
   *     traveller, how the day is shaped, how the options differ
   *
   * A price the model merely remembers is not a price. Without a grounded
   * search the budget is dropped and the client shows 價格需確認, because a
   * remembered figure and a looked-up one look identical on screen.
   */
  /**
   * One sentence, taken apart into the brief the form already holds.
   *
   * 「11月去東京五天，兩個人，喜歡美術館、咖啡廳和購物，不想太趕。住宿在新宿，想去
   * teamLab。」 — a parse, not research, so no grounded search and no browsing:
   * every answer is already inside the sentence, and a model that goes looking
   * is a model that can come back with a fact nobody asked for.
   *
   * Absent is a real answer here. The schema has no required field, and the
   * prompt says so in as many words — a sentence that never mentions how many
   * people must come back without `travellers`, because a confident 2 reads
   * exactly like a stated 2 on the form that follows.
   */
  app.post("/api/trip-brief/parse", async (req, res) => {
    const sentence = typeof req.body?.sentence === "string" ? req.body.sentence.trim().slice(0, 600) : "";
    if (!sentence) { res.status(400).json({ error: "先寫一句話描述你想去的旅行。" }); return; }
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) { res.status(503).json({ error: "現在無法解析，請直接填下面的表單。" }); return; }

    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await withModelFallback(model => ai.models.generateContent({
        model,
        contents: `把下面這句話拆成旅行規劃的欄位。這是「讀出使用者說了什麼」，不是查資料也不是替他決定。

"""
${sentence}
"""

規則：
1. 沒有說到的欄位就「不要回傳那個欄位」。不要猜、不要補預設值。沒說幾個人就不要回 travellers，沒說步調就不要回 pace。
2. startDate / endDate 只有在句子講出明確日期（像「11/3 到 11/7」「2026-11-03」）時才填，格式 YYYY-MM-DD。
3. 只講月份（像「11月」）時，填 month（1–12），絕對不要自己編出 startDate。只講天數（像「五天」）時填 days。
4. pace：「不想太趕」「悠閒」「慢慢玩」= 2；沒特別說 = 不要回傳；「想多去幾個地方」「緊湊」「充實」= 4。
5. transport 只能是 walk / drive / transit 的組合，而且只有句子真的提到走路、開車租車、搭大眾運輸時才填。
6. interests 放喜歡的類型（美術館、咖啡廳、購物）；mustDo 放指名一定要去的地點（teamLab）；lodging 放住宿的地點或區域（新宿）。這三個都用句子裡原本的講法，不要翻譯也不要擴寫。
7. destination 用句子裡的地名原文。
只回傳 JSON。`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              destination: { type: Type.STRING },
              travellers: { type: Type.NUMBER },
              startDate: { type: Type.STRING },
              endDate: { type: Type.STRING },
              month: { type: Type.NUMBER },
              days: { type: Type.NUMBER },
              pace: { type: Type.NUMBER },
              transport: { type: Type.ARRAY, items: { type: Type.STRING } },
              dayStartTime: { type: Type.STRING },
              interests: { type: Type.ARRAY, items: { type: Type.STRING } },
              mustDo: { type: Type.ARRAY, items: { type: Type.STRING } },
              lodging: { type: Type.STRING },
            },
          },
        },
      }));

      const parsed = JSON.parse(response.text || "{}");
      res.json(parsed);
    } catch (error) {
      console.error("Trip brief parse failed:", error);
      res.status(502).json({ error: "這句話現在讀不出來，直接填下面的表單也可以。" });
    }
  });

  /**
   * What a place is known for, when nobody wrote anything about it.
   *
   * 「像收藏了這間店 但沒有相關旅行筆記 可以讓AI爬文看這間店有名的是什麼嗎？」 —
   * a place saved from a map link arrives with an address, a rating and a
   * category, and nothing a person would actually tell you about it.
   *
   * Grounded, and refused outright without grounding. 「有名的是什麼」 is
   * exactly the question a model answers most confidently from memory and most
   * often wrongly: a plausible signature dish at a restaurant that has never
   * served it is indistinguishable on screen from a looked-up one. If the
   * search tool is unavailable this returns nothing rather than a guess.
   *
   * Short points, in the traveller's language, each standing on its own — this
   * sits where a fellow traveller's notes would sit, and it is labelled as the
   * machine's work precisely because it is in their place.
   */
  /**
   * What people wrote on the map about a place.
   *
   * 「沒辦法觸發Google map上的評論 或是 小紅書上的內容嗎」 — and the map's own
   * reviews are the answer that can actually be given. They are first-party
   * data on a Details call this app already makes, written by people who went,
   * and they arrive attributed, which is the difference between quoting
   * somebody and summarising them.
   *
   * 小紅書 has no API and its terms forbid scraping; there is no version of
   * that which is not somebody else's content taken without permission.
   *
   * Cached for five minutes, like the photos. Google's terms do not allow
   * reviews to be stored, and a cache that outlives the session is storage.
   */
  app.post("/api/places/reviews", async (req, res) => {
    const placeId = typeof req.body?.placeId === "string" ? req.body.placeId.trim() : "";
    if (!placeId || !process.env.GOOGLE_MAPS_API_KEY) { res.json({ reviews: [] }); return; }
    const cached = placeReviewsCache.get(placeId);
    if (cached && cached.expiresAt > Date.now()) { res.json({ reviews: cached.value }); return; }
    try {
      const response = await billedFetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=zh-TW`, {
        headers: {
          "X-Goog-Api-Key": process.env.GOOGLE_MAPS_API_KEY,
          "X-Goog-FieldMask": "reviews",
        },
        signal: AbortSignal.timeout(6_000),
      });
      if (!response.ok) { res.json({ reviews: [] }); return; }
      const details = await response.json() as {
        reviews?: Array<{
          rating?: number;
          relativePublishTimeDescription?: string;
          text?: { text?: string };
          originalText?: { text?: string };
          authorAttribution?: { displayName?: string; photoUri?: string; uri?: string };
        }>;
      };
      const reviews = (details.reviews ?? [])
        .map(review => ({
          rating: typeof review.rating === "number" ? review.rating : undefined,
          when: review.relativePublishTimeDescription ?? "",
          // The translated text when Google has one, the original otherwise:
          // a review nobody can read is not a review.
          text: (review.text?.text || review.originalText?.text || "").trim(),
          authorName: review.authorAttribution?.displayName ?? "",
          authorPhoto: review.authorAttribution?.photoUri ?? "",
          authorUrl: review.authorAttribution?.uri ?? "",
        }))
        .filter(review => review.text)
        .slice(0, 5);
      placeReviewsCache.set(placeId, { expiresAt: Date.now() + 5 * 60_000, value: reviews });
      res.json({ reviews });
    } catch {
      res.json({ reviews: [] });
    }
  });

  /**
   * A picture of a product, found on the web.
   *
   * 「不 我覺得在網路上抓圖也很有幫助」 — asked for after I had refused it, and
   * it is his call. What I keep is the part that makes it honest: the page it
   * came from travels with the image, so a row can say where its picture is
   * from, and a wrong picture can be recognised as a wrong picture rather than
   * trusted because it looks like a product shot.
   *
   * Grounded, and empty without grounding, for the same reason as the place
   * lookup: an image URL a model remembers is a URL that 404s or belongs to
   * something else entirely.
   *
   * Nothing is copied or stored server-side. This returns a link; the client
   * renders it and can drop it.
   */
  /**
   * What one product costs here and there, looked up.
   *
   * 「也要幫忙比價 台灣屈臣氏啊 蝦皮價格 / 日本松本清 或是其他大的美妝店大概是
   * 什麼價格」 — the question a traveller is actually asking in the aisle is
   * 「is this worth carrying home」, and that is a comparison, not a price.
   *
   * Grounded and sourced, or nothing. §6 of `docs/PRODUCT.md` settles who may
   * claim a price: a figure nobody looked up is 價格需確認, and a remembered
   * one is indistinguishable on screen from a checked one. Every row returned
   * here carries the page it was read from; a row without one is dropped.
   *
   * Never stored. A price read today is a fact about today, and a cached one
   * is a claim about a day that has passed — see the same reasoning in
   * `docs/PRODUCT.md` about menu prices going stale.
   */
  /*
    Prices already read today, so opening the list again is free.

    「我希望不要需要我點選後才查價 一開始就要直接查了」 — which turns one
    traveller opening a sixteen-row list into thirty-two searches, and doing
    that four times in an afternoon is most of a day's free allowance spent
    re-reading the same shelf.

    Twelve hours, because a price read this morning is still what the shop is
    charging this afternoon, and because the point of the number on the screen
    is 「roughly, is this worth carrying home」. Successful reads only: a quota
    refusal cached is a refusal that outlives its cause.
  */
  const PRICE_CACHE_MS = 12 * 60 * 60 * 1000;
  const priceCache = new Map<string, { at: number; body: unknown }>();

  /*
    One day's rate, for 「日本價格有日幣金額 那要直接換算：約台幣xxxx」.

    The same published feed `/api/exchange-rate` already prefers: no key, no
    quota, and authoritative in a way a model reading search results is not.
    Held for the day, because sixteen rows asking for the same rate sixteen
    times is sixteen requests for one number.

    約 and never 「這邊比較便宜」. The conversion is arithmetic the traveller
    was going to do anyway; which side is cheaper needs a tax-refund
    assumption and a view on baggage, and a sentence this app wrote would be
    read as advice.
  */
  const fxCache = new Map<string, { at: number; rate: number }>();
  const rateBetween = async (from: string, to: string): Promise<number | null> => {
    if (from === to) return 1;
    const key = `${from}>${to}`;
    const held = fxCache.get(key);
    if (held && Date.now() - held.at < PRICE_CACHE_MS) return held.rate;
    try {
      const response = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(from)}`, {
        signal: AbortSignal.timeout(6_000),
      });
      if (!response.ok) return null;
      const rate = rateFromFxResponse(await response.json(), to);
      if (rate === null) return null;
      fxCache.set(key, { at: Date.now(), rate });
      return rate;
    } catch {
      return null;
    }
  };

  /*
    約台幣, on every quote that is not already in the money being compared to.

    A rate that could not be read leaves the quote alone rather than guessing
    one: a converted figure and an invented one look identical on screen.
  */
  const withHomeAmount = async <T extends { amount: number; currency: string }>(
    quotes: T[],
    homeCurrency: string,
  ) => {
    const currencies = [...new Set(quotes.map(quote => quote.currency))]
      .filter(code => code !== homeCurrency);
    const rates = new Map<string, number>();
    await Promise.all(currencies.map(async code => {
      const rate = await rateBetween(code, homeCurrency);
      if (rate !== null) rates.set(code, rate);
    }));
    return quotes.map(quote => {
      const rate = rates.get(quote.currency);
      return rate
        ? { ...quote, approxHome: Math.round(quote.amount * rate), homeCurrency }
        : quote;
    });
  };

  app.post("/api/shopping/price-check", async (req, res) => {
    const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 120) : "";
    const brand = typeof req.body?.brand === "string" ? req.body.brand.trim().slice(0, 60) : "";
    if (!name) { res.status(400).json({ error: "A product is required." }); return; }

    /*
      The search, when there is one. 「價格的部分 不能也用brave搜尋嗎」.

      Before the model, not after it: the grounding allowance has been spent
      since the morning of 2026-10-21 and 「比一下台／日價格」 has been
      answering with a quota notice ever since. A search that returns nothing
      falls through to the model, which is the better reader when it can run.

      Each quote keeps the page it was read from, and the reply says these
      came from search results rather than from a shop — the snippet cannot
      know whether it was pricing the same size.
    */
    /*
      The two countries this list is comparing. 「Use the user's Profile
      country of residence as the default comparison country」, with a
      per-trip override — both resolved on the client, which is where the
      trip and the profile live, and sent as codes.

      Defaulted to 日本 against 台灣 only when the client sent neither, so a
      build that has not been updated yet keeps answering the way it did.
    */
    /*
      Whether somebody asked for this, or a list merely opened.

      Opening a list is sixteen rows at once and happens all day; pressing
      重新查價 is one row and happens when the answer looked wrong. Only the
      second may spend the extra searches, and only the second may ignore a
      cached answer.
    */
    const harder = req.body?.refresh === true;

    /*
      Pages the traveller named, one per country.

      「這兩個我隨便搜都知道價格」 — Chanel publishes no price anywhere a
      program can reach, and he can produce the right page in thirty seconds.
      Where a row carries one, that page is read instead of searching: no
      query, no ranking, no match, because a page a person chose has already
      answered the only question those stages exist to answer.
    */
    const pinned: Record<string, string> = {};
    const givenUrls = req.body?.priceUrls;
    if (givenUrls && typeof givenUrls === "object") {
      for (const [code, url] of Object.entries(givenUrls as Record<string, unknown>)) {
        if (typeof url === "string" && /^https:\/\//.test(url.trim())) {
          pinned[String(code).toUpperCase()] = url.trim();
        }
      }
    }

    const destination = comparisonCountry(req.body?.destinationCountry) ?? comparisonCountry("JP");
    const home = comparisonCountry(req.body?.homeCountry) ?? comparisonCountry("TW");
    const inPlay = destination && home && destination.code !== home.code
      ? [destination, home]
      : [];
    if (inPlay.length < 2) {
      res.json({ quotes: [], readAt: new Date().toISOString(), source: "search" });
      return;
    }

    /*
      The reading rules are part of the key. A price cached before the
      product-match gate existed was read under rules that let a serum answer
      for a sheet mask, and twelve hours is long enough for that to outlive
      the deploy that fixed it.
    */
    const READER = "v5-why";
    const cacheKey = `${READER}|${name}|${brand}|${inPlay.map(entry => entry.code).join('-')}|${Object.entries(pinned).sort().map(([code, url]) => `${code}=${url}`).join(',')}`.toLocaleLowerCase();
    const cached = priceCache.get(cacheKey);
    if (!harder && cached && Date.now() - cached.at < PRICE_CACHE_MS) {
      res.json(cached.body);
      return;
    }

    const search = imageSearchConfig();
    if (search?.provider === "brave") {
      try {
        /*
          One country at a time, not both at once.

          Brave's free plan allows one query per second, and asking for two
          countries in parallel was two in the same instant. It has not
          refused yet, which is luck rather than design.
        */
        const perCountry: SearchCandidate[][] = [];
        /*
          Why the search gave nothing, when it gave nothing.

          「Never display quota failure as if the product has no price」 — and
          this swallowed exactly that. `catch(() => [])` turned a 429 into an
          empty list, which every stage downstream read as 「no shop sells
          this」. For a whole morning that was true; the afternoon it stopped
          being true, every row on the list said 沒查到 at once and nothing
          anywhere said why.
        */
        const searchTrouble = new Map<string, "quota_exceeded" | "search_unavailable">();
        /*
          What the provider actually answered, carried out of the server.

          Without it 「search_unavailable」 is a shrug: a revoked key, a rate
          limit, a timeout and a network fault all read the same from
          outside, and the one person who can fix each of them is looking at
          the screen rather than at the logs.
        */
        let searchStatus: number | string | undefined;
        for (const country of inPlay) {
          try {
            perCountry.push(await searchCandidates({
              name, brand, country, inPlay, apiKey: search.apiKey, harder,
            }));
          } catch (error) {
            const status = (error as { status?: number })?.status;
            searchTrouble.set(
              country.code,
              /*
                402 is how Brave says the month's allowance is spent; 429 is
                how it says 「not this second」. Both are the allowance rather
                than the product, and 402 had been reading as 「the search is
                broken」 — which sent nobody anywhere useful.
              */
              status === 402 || status === 429 ? "quota_exceeded" : "search_unavailable",
            );
            searchStatus = status ?? (error as Error)?.name ?? "error";
            console.error(`Price search failed for ${country.code}:`, status ?? error);
            perCountry.push([]);
          }
        }

        /*
          Ask the pages, not the snippets. 「我覺得你要努力找到」.

          The snippet used to decide which results were worth fetching, which
          put the least reliable reader in front of the most reliable one: a
          product page whose first hundred characters happen to describe the
          ingredients was discarded before its structured price was ever
          read. Now every product page the search returned is asked, and the
          snippet is only consulted when the page publishes nothing.

          Costs no extra Brave requests — the search already returned these
          results — and the whole answer is held for twelve hours, so only
          the first traveller to open the list waits.
        */
        /* Diagnostics, asked for explicitly and never by the app. */
        const explaining = req.body?.explain === true;
        const explain: unknown[] = [];

        const PAGES_PER_COUNTRY = 5;
        const QUOTES_PER_COUNTRY = 2;

        const perCountryQuotes = await Promise.all(perCountry.map(async (candidates, at) => {
          const country = inPlay[at];

          /*
            A page the traveller named answers for itself.

            Read whole: no match gate, because the question 「is this the
            product」 was settled by the person who pasted the address, and no
            ranking, because there is nothing to rank. The cheapest offer on
            it is taken, which is the same rule a shop's own page gets.
          */
          const chosen = pinned[country.code];
          if (chosen) {
            const read = await readPage(chosen, undefined, country.currency)
              .catch(() => ({ reachable: false, price: null, offers: [] }));
            const offer = [...read.offers]
              .filter(entry => entry.currency === country.currency)
              .sort((left, right) => left.amount - right.amount)[0];
            return {
              countryCode: country.code,
              gtin: offer?.gtin,
              quotes: (offer
                ? [{
                  countryCode: country.code,
                  shop: (() => { try { return new URL(chosen).hostname.replace(/^www\./, ""); } catch { return country.displayName; } })(),
                  amount: offer.amount,
                  currency: offer.currency,
                  sourceUrl: chosen,
                  verified: true,
                  match: "exact" as const,
                  matchReasonKey: "shopping.match.pageYouChose",
                  ...(offer.fromText ? { priceFromText: true } : {}),
                  placement: "host" as const,
                }]
                : []) as SearchedQuote[],
              status: offer
                ? "ok" as const
                : read.reachable
                  ? "found_no_price" as const
                  : "not_found" as const,
            };
          }
          /*
            Spend the page-open budget on shops this market's travellers
            would name.

            Five pages per country is a budget, and the diagnostic showed it
            going on department-store brand indexes while 松本清 sat further
            down the list. The search stays open — a shop nobody listed is
            still allowed to answer, which is how 無印's own storefront and
            every market this app has not thought about keep working — but it
            is opened after the ones we recognise rather than instead of them.
          */
          const looking = [...candidates]
            .sort((left, right) => Number(isTrustedShop(right.host, country.code))
              - Number(isTrustedShop(left.host, country.code)))
            .slice(0, PAGES_PER_COUNTRY);
          const read = await Promise.all(looking.map(candidate =>
            /*
              The country's own currency goes with the request. It is what
              lets a page that published nothing for machines be read at all:
              without a currency to insist on, 「$908」 is a number and not an
              amount, and that number was HK$908.
            */
            readPage(candidate.url, undefined, country.currency)
              .catch(() => ({ reachable: false, price: null, offers: [] }))));

          const quotes: SearchedQuote[] = [];
          /*
            Why a country ended with nothing, kept apart as it happens.

            「找不到muji根本不合理」 — the row said 找到賣場，但頁面沒標價 for
            both countries, and that was not what happened: shop.muji.tw was
            found, its pages do publish prices, and the match rejected them
            because they are 米糠發酵導入美容液 and 化妝水 rather than the mask.
            Pages that priced something else and pages that priced nothing
            had been written as the same sentence, and only one of them tells
            the traveller what to do.
          */
          let pricedSomethingElse = false;
          let pricedNothing = false;
          /** The JAN/EAN of the thing this country confirmed it was looking at. */
          let barcodeSeen: string | undefined;

          looking.forEach((candidate, index) => {
            const { reachable, offers } = read[index];

            /*
              A link that does not open is not a quote. 「我點入後會有找不到
              網頁的狀況」 — the page failing and the page saying nothing used
              to be the same answer, so a shop that returned 403 still had
              its snippet price printed beside a dead link.
            */
            if (!reachable) return;

            /*
              Which of the things this page sells is the thing on the list.

              This question had never been asked. 米糠发酵修护舒缓湿敷面膜 was
              quoted NT$490 off a page titled 米糠發酵導入美容液 — right shop,
              real price, wrong product — and every check downstream passed
              because all any of them received was a number.

              A page offering several things is ordinary: a size picker, a
              related-items rail, an article's two affiliate links. The one
              that matches is taken and the rest are left; none matching is
              the same as the page having no price for us.
            */
            const judged = offers
              .map(offer => ({
                offer,
                /*
                  Both names, because a shop with a shade picker names its
                  offer 「05甜美杏桃」 and leaves 腮紅 on the product around it.
                  Either one identifying the product is enough.
                */
                match: matchProduct(
                  { name, brand, spec: brand },
                  [offer.productName, offer.name].filter(Boolean).join(' '),
                ),
              }))
              .filter(({ match }) => match.confidence !== "none")
              .sort((left, right) => Number(right.match.confidence === "exact")
                - Number(left.match.confidence === "exact"));

            /*
              What was looked at and what happened to it.

              「你要加油 想一想怎麼能做到這件事」 — every lever left is behind a
              question this endpoint could not answer: which pages did it
              open, what did they say they were selling, and which rule threw
              each one away. Four defects today were diagnosed by reading the
              page by hand because that was the only way to see. Off unless a
              caller asks, never reached by the app, and no user-visible
              behaviour depends on it.
            */
            if (explaining) {
              explain.push({
                country: country.code,
                url: candidate.url,
                offers: offers.map(offer => ({
                  name: [offer.productName, offer.name].filter(Boolean).join(" ").slice(0, 120),
                  amount: offer.amount,
                  currency: offer.currency,
                  fromText: offer.fromText === true,
                })),
                verdicts: judged.map(({ match }) => `${match.confidence}: ${match.reasonKey}`),
              });
            }

            const best = judged[0];
            if (!best) {
              if (offers.length > 0) pricedSomethingElse = true;
              else pricedNothing = true;
            }
            if (best) {
              /*
                The shop's own statement, with its own currency. A page that
                prices itself in money neither country spends is a page for
                somebody else's trip.
              */
              const stating = inPlay.find(entry => entry.currency === best.offer.currency);
              if (!stating) return;
              quotes.push({
                countryCode: stating.code,
                shop: candidate.host,
                amount: best.offer.amount,
                currency: best.offer.currency,
                sourceUrl: candidate.url,
                verified: true,
                match: best.match.confidence === "exact" ? "exact" as const : "probable" as const,
                matchReasonKey: best.match.reasonKey,
                ...(best.match.reasonParams ? { matchReasonParams: best.match.reasonParams } : {}),
                /*
                  A number beside the word 価格 is a weaker statement than
                  structured data and is carried as one, so the screen can
                  say 頁面標示價 rather than letting the two read alike.
                */
                ...(best.offer.fromText ? { priceFromText: true } : {}),
                /*
                  Read off the listing's own name, not the row's: the shop is
                  the one saying 「45ml*3個セット」. Absent when it sells one,
                  which is almost always.
                */
                ...(() => {
                  const pack = packSizeIn([best.offer.productName, best.offer.name].filter(Boolean).join(" "));
                  return pack ? { packSize: pack } : {};
                })(),
                placement: candidate.country ? "host" : "mark",
              });
              if (best.offer.gtin) barcodeSeen = best.offer.gtin;
              return;
            }

            /*
              Nothing on the page matched, or the page published no price.

              The snippet used to be kept here, marked 未比對商品. 「A false
              price must be rejected even if this means returning fewer
              results」 — and the evidence agreed with the instruction: every
              figure that survived this way and was later checked was wrong.
              雪肌精 came back NT$3,899 off a bundle, クレンジングシート ¥2,000
              off askul's brand index when the product costs ¥390.

              So the page not answering is now an answer. The country keeps
              what it could verify and says plainly that it found shops and
              no price, which is a different thing from finding nothing.
            */
          });

          const kept = quotes
            .filter(quote => quote.countryCode === country.code)
            /*
              A checked price outranks a guessed one, and an exact match
              outranks a probable one, whatever order they arrived in.
            */
            .sort((left, right) => (Number(right.verified) - Number(left.verified))
              || (Number(right.match === "exact") - Number(left.match === "exact")))
            .slice(0, QUOTES_PER_COUNTRY);

          /*
            「The UI should not collapse every failure into 沒查到」.

            Shops were found and none of them would say what this costs is a
            different answer from nothing matching the search at all, and
            only this loop knows which happened.
          */
          return {
            countryCode: country.code,
            quotes: kept,
            /*
              The barcode off whatever page this country did verify, for the
              country that verified nothing to search by.
            */
            gtin: barcodeSeen,
            status: searchTrouble.get(country.code)
              ?? (kept.length > 0
              ? "ok" as const
              : pricedSomethingElse
                ? "no_match" as const
                : pricedNothing
                  ? "found_no_price" as const
                  : "not_found" as const),
          };
        }));

        /*
          The barcode bridge.

          A JAN/EAN names the product itself in a way no language does: the
          box of 無印 wipes is 4550002547738 in Tokyo and in Taipei, whatever
          either shop writes on the shelf. So when one country verified a
          page that published a barcode and the other country found nothing,
          the barcode is what the other country is asked for — and the answer
          needs no translating, no brand table and no name comparison,
          because a page publishing that same barcode is selling that same
          thing.

          One extra search, for a column that was about to be empty. Never
          for a product that already has both.
        */
        const barcode = perCountryQuotes.map(found => found.gtin).find(Boolean);
        if (barcode) {
          for (const found of perCountryQuotes) {
            if (found.status === "ok" || searchTrouble.has(found.countryCode)) continue;
            const country = inPlay.find(entry => entry.code === found.countryCode);
            if (!country) continue;

            let byBarcode: Awaited<ReturnType<typeof searchCandidates>> = [];
            try {
              byBarcode = await searchCandidates({
                name: barcode, country, inPlay, apiKey: search.apiKey,
              });
            } catch {
              continue;
            }

            for (const candidate of byBarcode.slice(0, 3)) {
              const read = await readPage(candidate.url, undefined, country.currency)
                .catch(() => ({ reachable: false, price: null, offers: [] }));
              if (!read.reachable) continue;
              /*
                Only a page that publishes the same barcode. A search for a
                number also returns pages that merely mention it, and the
                whole value of this route is that identity is certain rather
                than argued.
              */
              const same = read.offers.find(offer => offer.gtin === barcode);
              if (!same) continue;
              const stating = inPlay.find(entry => entry.currency === same.currency);
              if (!stating || stating.code !== country.code) continue;

              found.quotes.push({
                countryCode: country.code,
                shop: candidate.host,
                amount: same.amount,
                currency: same.currency,
                sourceUrl: candidate.url,
                verified: true,
                match: "exact" as const,
                matchReasonKey: "shopping.match.barcodeMatches",
                matchReasonParams: { barcode },
                ...(same.fromText ? { priceFromText: true } : {}),
                ...(() => {
                  const pack = packSizeIn([same.productName, same.name].filter(Boolean).join(" "));
                  return pack ? { packSize: pack } : {};
                })(),
                placement: candidate.country ? "host" as const : "mark" as const,
              });
              found.status = "ok" as const;
              break;
            }
          }
        }

        const quotes = await withHomeAmount(
          perCountryQuotes.flatMap(found => found.quotes),
          home.currency,
        );
        const byCountry = Object.fromEntries(
          perCountryQuotes.map(found => [found.countryCode, found.status]),
        );
        if (quotes.length > 0) {
          const body = { quotes, byCountry, readAt: new Date().toISOString(), source: "search" };
          /* Never cached with diagnostics attached, and never cached from one. */
          if (explaining) { res.json({ ...body, explain }); return; }
          priceCache.set(cacheKey, { at: Date.now(), body });
          res.json(body);
          return;
        }
        if (explaining) {
          res.json({ quotes: [], byCountry, readAt: new Date().toISOString(), source: "search", explain });
          return;
        }
        /*
          Nothing verified anywhere still carries why, per country: 「found
          shops, none would say」 sends a traveller to look, 「found nothing」
          tells them to check the name.
        */
        /*
          Nothing verified anywhere still carries why, per country, and it is
          never cached when the reason is that the search itself refused —
          「額度用完了」 becomes false and a cached refusal outlives its cause.
        */
        const troubled = Object.values(byCountry)
          .some(status => status === "quota_exceeded" || status === "search_unavailable");
        const body = {
          quotes: [],
          byCountry,
          ...(searchStatus !== undefined ? { searchStatus } : {}),
          readAt: new Date().toISOString(),
          source: "search",
        };
        if (!troubled) priceCache.set(cacheKey, { at: Date.now(), body });
        res.json(body);
        return;
      } catch (error) {
        console.error("Price search failed:", error);
      }
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      /*
        The search ran and found nothing, and that is 「沒查到」 rather than
        「查不到價格」. One says this product has no price the web will show;
        the other says the lookup is broken, and they ask opposite things of
        the reader.
      */
      if (search?.provider === "brave") {
        const body = { quotes: [], readAt: new Date().toISOString(), source: "search" };
        priceCache.set(cacheKey, { at: Date.now(), body });
        res.json(body);
        return;
      }
      res.status(503).json({ error: "現在查不到價格。" });
      return;
    }

    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await withModelFallback(model => ai.models.generateContent({
        model,
        contents: `查這個商品現在在${destination.displayName}和${home.displayName}的售價。

商品：${name}
${brand ? `品牌：${brand}` : ""}

規則：
1. 一定要搜尋查過才寫，查不到就回空陣列。不要憑印象給價格。
2. 每一筆都要有 sourceUrl，就是你讀到那個價格的頁面網址。沒有網址的不要回。
3. 只看這兩個地方的商家，不要列其他國家的價格。
4. countryCode 只能填 ${destination.code} 或 ${home.code}。
5. amount 填數字，currency 填 ${destination.currency} 或 ${home.currency}。
6. shop 填店名。
7. 同一個地區最多回兩筆，挑最有代表性的。
只回傳 JSON。`,
        config: { tools: [{ googleSearch: {} }] },
      }));

      const text = (response.text || "").trim();
      const start = text.indexOf("[");
      const end = text.lastIndexOf("]");
      let prices: Array<Record<string, unknown>> = [];
      try {
        const parsed = JSON.parse(start >= 0 && end > start ? text.slice(start, end + 1) : "[]") as unknown;
        prices = Array.isArray(parsed) ? parsed as Array<Record<string, unknown>> : [];
      } catch { prices = []; }

      /*
        A row without a page behind it is a remembered price wearing the same
        clothes as a looked-up one. Dropped rather than shown unlabelled.
      */
      const quotes = prices
        .filter(row => typeof row.sourceUrl === "string" && /^https:\/\//.test(row.sourceUrl as string))
        .filter(row => Number.isFinite(Number(row.amount)) && Number(row.amount) > 0)
        .map(row => {
          const stated = typeof row.countryCode === "string" ? row.countryCode.trim().toUpperCase() : "";
          const named = inPlay.find(entry => entry.code === stated) ?? home;
          return {
            countryCode: named.code,
            shop: typeof row.shop === "string" ? row.shop.trim() : "",
            amount: Number(row.amount),
            currency: typeof row.currency === "string" && row.currency.trim()
              ? row.currency.trim().toUpperCase()
              : named.currency,
            sourceUrl: row.sourceUrl as string,
          };
        })
        .slice(0, 4);

      /*
        An empty answer is an answer and is cached too: a product the search
        has nothing on at 02:00 has nothing on it at 02:05 either, and 「沒查
        到」 asked sixteen times an hour spends the allowance the products it
        could find will need.
      */
      const body = { quotes: await withHomeAmount(quotes, home.currency), readAt: new Date().toISOString() };
      priceCache.set(cacheKey, { at: Date.now(), body });
      res.json(body);
    } catch (error) {
      console.error("Price check failed:", error);
      /*
        No longer 「明天再試」.

        That sentence was a promise, and 「怎麼一直顯示這個」 is what happened
        when it could not be kept: the allowance ran out on the morning of
        2026-10-21 and was still refusing at 00:04 the next day, so whatever
        bounds it, a calendar day is not it. Saying what actually unblocks it
        is both true and actionable; telling somebody to come back tomorrow
        sends them away to find the same thing waiting.
      */
      /*
        The search already ran and found nothing.

        「網路查詢的額度用完了，要在 Google AI Studio 提高才會恢復」 appeared
        on the Chanel row, and it was not true of what happened: the web
        search ran, no page matched, and the model underneath — kept as a
        second opinion — then failed on a quota of its own. Reporting its
        failure tells the traveller to go and change a setting that would not
        have helped, about a product the search genuinely could not find.

        A quota notice is still shown when there was no search to run, which
        is the one case where it is the whole story.
      */
      if (search?.provider === "brave") {
        const body = { quotes: [], readAt: new Date().toISOString(), source: "search" };
        priceCache.set(cacheKey, { at: Date.now(), body });
        res.json(body);
        return;
      }
      res.status(isSearchQuotaError(error) ? 429 : 502).json({
        error: isSearchQuotaError(error)
          ? "網路查詢的額度用完了，要在 Google AI Studio 提高才會恢復。"
          : "現在查不到價格。",
      });
    }
  });

  app.post("/api/shopping/product-image", async (req, res) => {
    const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 120) : "";
    const brand = typeof req.body?.brand === "string" ? req.body.brand.trim().slice(0, 60) : "";
    if (!name) { res.status(400).json({ error: "A product is required." }); return; }
    /*
      Image search first, when it is configured.

      「我真心希望看到品名之後可以在網路上抓商品圖」 — and the model route
      below cannot run: the grounding allowance has been exhausted since the
      morning of 2026-10-21 and does not reset on a calendar day. Custom
      Search answers the one question this endpoint actually asks, returns the
      image and its page as data rather than as prose to be audited, and bills
      nothing for the first hundred a day.

      The model stays underneath as the fallback for a deployment with no
      search engine configured, which is every deployment until one is.
    */
    const imageSearch = imageSearchConfig();
    if (imageSearch) {
      try {
        const found = await searchProductImage({ name, brand, config: imageSearch });
        res.json(found ?? { imageUrl: "", pageUrl: "" });
        return;
      } catch (error) {
        /*
          The allowance, said as the allowance.

          `isSearchQuotaError` was written for the model's quota and knows
          nothing about the image search's: Brave answers 402 when the
          month is spent and 429 when it means 「not this second」, and both
          were landing on 「現在找不到商品圖片」 — a sentence about the product,
          for a problem that has nothing to do with it. The whole list lost
          its pictures this afternoon and the screen blamed the products.
        */
        const status = (error as { status?: number })?.status;
        const spent = status === 402 || status === 429 || isSearchQuotaError(error);
        console.error("Image search failed:", status ?? error);
        res.status(spent ? 429 : 502).json({
          error: spent
            ? "圖片搜尋的額度用完了，稍後再找。"
            : "現在找不到商品圖片。",
          ...(status !== undefined ? { searchStatus: status } : {}),
        });
        return;
      }
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) { res.status(503).json({ error: "現在找不到商品圖片。" }); return; }

    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await withModelFallback(model => ai.models.generateContent({
        model,
        contents: `幫這個商品找一張商品圖片的直接網址。

商品：${name}
${brand ? `品牌：${brand}` : ""}

規則：
1. 一定要用搜尋查過，不要憑印象寫網址。
2. imageUrl 必須是 https 開頭、而且是圖片檔本身（.jpg / .jpeg / .png / .webp）。
3. pageUrl 是那張圖所在的網頁。
4. 優先用品牌官網或正式電商頁面的商品圖。
5. 找不到就兩個欄位都回空字串，不要編。
只回傳 JSON，格式：{"imageUrl":"...","pageUrl":"..."}`,
        config: { tools: [{ googleSearch: {} }] },
      }));

      const text = (response.text || "").trim();
      const start = text.indexOf("{");
      const end = text.lastIndexOf("}");
      let imageUrl = "";
      let pageUrl = "";
      try {
        const parsed = JSON.parse(start >= 0 && end > start ? text.slice(start, end + 1) : "{}") as Record<string, unknown>;
        imageUrl = typeof parsed.imageUrl === "string" ? parsed.imageUrl.trim() : "";
        pageUrl = typeof parsed.pageUrl === "string" ? parsed.pageUrl.trim() : "";
      } catch { imageUrl = ""; }

      // Checked rather than trusted: a model asked for an image URL will
      // happily return a search page, and that renders as a broken square.
      const looksLikeAnImage = /^https:\/\/\S+\.(jpe?g|png|webp)(\?\S*)?$/i.test(imageUrl);
      if (!looksLikeAnImage) { res.json({ imageUrl: "", pageUrl: "" }); return; }
      res.json({ imageUrl, pageUrl: /^https:\/\//.test(pageUrl) ? pageUrl : "" });
    } catch (error) {
      console.error("Product image lookup failed:", error);
      res.status(isSearchQuotaError(error) ? 429 : 502).json({
        error: isSearchQuotaError(error)
          ? "網路查詢的額度用完了，要在 Google AI Studio 提高才會恢復。"
          : "現在找不到商品圖片。",
      });
    }
  });

  app.post("/api/places/highlights", async (req, res) => {
    const placeName = typeof req.body?.placeName === "string" ? req.body.placeName.trim().slice(0, 120) : "";
    const address = typeof req.body?.address === "string" ? req.body.address.trim().slice(0, 200) : "";
    const city = typeof req.body?.city === "string" ? req.body.city.trim().slice(0, 60) : "";
    if (!placeName) { res.status(400).json({ error: "A place is required." }); return; }
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) { res.status(503).json({ error: "現在查不到這家店的資料。" }); return; }

    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await withModelFallback(model => ai.models.generateContent({
        model,
        contents: `查一下這個地點，告訴旅行者「這裡有名的是什麼」。

地點：${placeName}
${address ? `地址：${address}` : ""}
${city ? `城市：${city}` : ""}

規則：
1. 一定要用搜尋查過才寫。查不到就回空陣列，不要靠印象寫。
2. 每一點一句話，講具體的事：招牌菜、名物、為什麼有人特地來、什麼時段會排隊、幾樓在賣什麼。
3. 最多 4 點。沒有 4 點就少寫幾點，不要湊數。
4. 不要寫價格，不要寫營業時間——那兩樣另外有地方顯示，而且會過期。
5. 不要寫「值得一試」「氣氛很好」這種放在哪家店都成立的句子。
6. 地點、菜名保留原文寫法。
只回傳 JSON。`,
        config: {
          tools: [{ googleSearch: {} }],
        },
      }));

      /*
        Grounded search and `responseSchema` cannot be asked for together, so
        the JSON is read out of the text and anything unreadable is treated as
        no answer — which is the same outcome as a search that found nothing,
        and the right one.
      */
      const text = (response.text || "").trim();
      const start = text.indexOf("[");
      const end = text.lastIndexOf("]");
      const body = start >= 0 && end > start ? text.slice(start, end + 1) : "";
      let points: string[] = [];
      try {
        const parsed = JSON.parse(body || "[]") as unknown;
        if (Array.isArray(parsed)) {
          points = parsed
            .map(entry => (typeof entry === "string" ? entry : (entry as { text?: unknown })?.text))
            .filter((entry): entry is string => typeof entry === "string" && entry.trim().length > 0)
            .map(entry => entry.trim())
            .slice(0, 4);
        }
      } catch { points = []; }

      const grounding = (response as { candidates?: Array<{ groundingMetadata?: { groundingChunks?: Array<{ web?: { uri?: string; title?: string } }> } }> })
        .candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const sources = grounding
        .map(chunk => ({ title: chunk.web?.title ?? "", url: chunk.web?.uri ?? "" }))
        .filter(source => source.url)
        .slice(0, 3);

      // Nothing was read, so nothing is claimed.
      if (sources.length === 0) { res.json({ points: [], sources: [] }); return; }
      res.json({ points, sources });
    } catch (error) {
      console.error("Place highlights failed:", error);
      res.status(isSearchQuotaError(error) ? 429 : 502).json({
        error: isSearchQuotaError(error)
          ? "網路查詢的額度用完了，要在 Google AI Studio 提高才會恢復。"
          : "現在查不到這家店的資料。",
      });
    }
  });

  app.post("/api/activity-plans", async (req, res) => {
    const intent = typeof req.body?.intent === "string" ? req.body.intent.trim() : "";
    const destination = typeof req.body?.destination === "string" ? req.body.destination.trim() : "";
    const daysBrief = typeof req.body?.daysBrief === "string" ? req.body.daysBrief.trim().slice(0, 800) : "";
    const budgetBrief = typeof req.body?.budgetBrief === "string" ? req.body.budgetBrief.trim().slice(0, 300) : "";
    /*
      What the traveller already answered on 告訴我你的旅行計畫.

      「前面表單填好的資訊可以儲存帶入到這邊」 — this endpoint was given one
      sentence while the form beside it held the people, the pace, the start
      time and the car.

      It arrives as a sentence for the same reason daysBrief does: the prompt
      reads prose here, and a second shape for the same job is how one of
      them stops being read.
    */
    const travellerBrief = typeof req.body?.travellerBrief === "string" ? req.body.travellerBrief.trim().slice(0, 800) : "";
    // The flights and the hotel. See `planningAnchors` for why a plan
    // written without these reads exactly like one written with them.
    const anchorsBrief = typeof req.body?.anchorsBrief === "string" ? req.body.anchorsBrief.trim().slice(0, 900) : "";
    const originLatitude = Number(req.body?.originLatitude);
    const originLongitude = Number(req.body?.originLongitude);
    const hasOrigin =
      Number.isFinite(originLatitude) && Number.isFinite(originLongitude) &&
      Math.abs(originLatitude) <= 90 && Math.abs(originLongitude) <= 180;

    // A revision of one plan the traveller is already looking at, in their own
    // words. Same endpoint on purpose: a second route would carry its own
    // parsing, and every guard below — the derived duration, the preparation
    // cross-check, the price hierarchy — would be missing from it.
    const revisingPlan = req.body?.revising?.plan;
    const revisionNote = typeof req.body?.revising?.feedback === "string"
      ? req.body.revising.feedback.trim().slice(0, 500)
      : "";
    const isRevision = Boolean(revisingPlan && revisionNote);

    const apiKey = process.env.GEMINI_API_KEY;
    const mapsKey = process.env.GOOGLE_MAPS_API_KEY;
    if (!apiKey) { res.status(503).json({ error: "行程規劃服務尚未設定。" }); return; }
    if (!intent || intent.length > 500) { res.status(400).json({ error: "請描述你想做的事。" }); return; }

    // Stable from this first response onward, so every later event about this
    // set of options points at something that still exists.
    const requestId = `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

    // Revise what is on screen rather than start again: regenerating would
    // also discard the parts they did not complain about, which is most of it.
    const revisionBlock = isRevision
      ? `這位旅人已經看過下面這個方案，並且說了他想改的地方。\n\n【目前的方案】\n${JSON.stringify(revisingPlan).slice(0, 4000)}\n\n【他想改的地方】\n「${revisionNote}」\n\n請**只改他提到的部分**，其他保持原樣——他沒有抱怨的地方就是他接受的地方。改完只回傳這一個修訂後的方案（options 只放一個）。如果他的要求做不到（例如時間或距離不允許），照樣回傳方案，並在 tradeoff 裡誠實說明哪裡做不到、為什麼。\n\n`
      : "";

    try {
      const ai = new GoogleGenAI({ apiKey });
      const generationConfig = {
        contents: `${factsPreamble({ interfaceLanguage: interfaceLanguageOf(req) })}${revisionBlock}一位旅人正在規劃${destination ? `${destination}的` : ""}旅程，他說：「${intent}」。\n${daysBrief}\n${anchorsBrief}\n${travellerBrief}\n${budgetBrief}\n\n請先查資料，判斷從${destination || "他的目的地"}出發做這件事實際上是什麼樣子，然後提出 **2 到 3 個彼此明顯不同的方案**，幫他做決定。\n\n方案之間要有意義的差異（最省事／最適合這趟／完整體驗／較省錢／舒適便利／過夜），不要三張幾乎一樣的卡。**資料只支持一到兩個好方案時，就只給一到兩個**，不要湊數。\n\n每個方案：\n- title：看得出差異的名稱\n- whyItFits：為什麼這個方案適合「這一趟」，兩句話\n- tradeoff：這個方案的代價是什麼（時間、金錢、體力、彈性），一句話\n- durationDays：**這個方案本身**需要幾天（不是整趟旅程的天數）\n- characteristics：從 easiest / best_fit / fuller / lower_budget / premium / overnight 選 1 到 2 個\n- mainPlaceName：這個方案最主要的場所名稱，要真實存在、你在搜尋結果中看到的\n- budget：**只有查到實際價格時才填** min / max / currency，查不到就整個省略。不要用印象中的數字。\n- preparation：這個方案需要先準備的事，2 到 4 項，每項有 name 與 canBeHumanAssisted（是否適合請當地人代勞，例如打電話預約、現場陪同）。**行程裡出現的每一項需要事先安排的東西都必須在這裡**——行程寫了租車就要有預約租車，寫了渡輪就要有訂船票。行程做得到、但準備清單沒寫的事，使用者到現場才會發現。\n- items：逐時段行程，每項 time（HH:MM）、title、placeName、type（ACTIVITY/FOOD/TRANSPORT/HOTEL）、dayOffset（從 0 開始）、durationMinutes、notes\n\n另外給 intro：一句話說明你怎麼看這個需求，例如「從釜山安排滑雪，建議至少留 1 天」。\n\n嚴格規則：\n- 地點必須真實存在。不要編場館名稱。\n- **不要輸出任何網址**，連結由地圖服務提供。\n- **不要自己估交通時間**，交通由路線服務計算。\n- 不要宣稱有空位、可預約、已開放，除非查到的資料明確寫了。\n- 不確定的事寫進 notes 說需再確認，不要寫成事實。\n- **方案必須在 ${destination} 當地或一日可來回的範圍內**。需要搭國內線、跨島、或單程超過 4 小時交通才能抵達的地方，一律不要提出 —— 使用者填的是這個目的地，不是這個國家。例如目的地是沖繩就不要提東京或富士山。\n- 旅人的交通方式照上面寫的來。**有租車的日期只有列出來的那幾天** —— 不要假設整趟都有車；需要開車但不在那幾天的方案，要在 notes 寫明需要自行安排交通或改期。
- **沒有查到價格時，任何文字裡都不准出現金額**——intro、whyItFits、tradeoff 都一樣。不要寫「建議預算提高到 X 元」「門票約 X」。使用者不會分辨數字在欄位裡還是在句子裡，他會照著編預算。\n- **不要評論或形容這位旅人本身**（他的消費習慣、個性、經濟狀況）。預算數字只用來挑選合適的方案，不要寫成對他的描述。\n\n只回傳 JSON。`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              intro: { type: Type.STRING },
              options: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    whyItFits: { type: Type.STRING },
                    tradeoff: { type: Type.STRING },
                    durationDays: { type: Type.NUMBER },
                    characteristics: { type: Type.ARRAY, items: { type: Type.STRING, enum: ["easiest", "best_fit", "fuller", "lower_budget", "premium", "overnight"] } },
                    mainPlaceName: { type: Type.STRING },
                    budget: {
                      type: Type.OBJECT,
                      properties: { min: { type: Type.NUMBER }, max: { type: Type.NUMBER }, currency: { type: Type.STRING } },
                    },
                    preparation: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: { name: { type: Type.STRING }, canBeHumanAssisted: { type: Type.BOOLEAN } },
                        required: ["name"],
                      },
                    },
                    items: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          time: { type: Type.STRING },
                          title: { type: Type.STRING },
                          placeName: { type: Type.STRING },
                          type: { type: Type.STRING, enum: ["ACTIVITY", "FOOD", "TRANSPORT", "HOTEL"] },
                          dayOffset: { type: Type.NUMBER },
                          durationMinutes: { type: Type.NUMBER },
                          notes: { type: Type.STRING },
                        },
                        required: ["time", "title", "type"],
                      },
                    },
                  },
                  required: ["title", "whyItFits", "durationDays", "items"],
                },
              },
            },
            required: ["options"],
          },
        },
      } as const;

      // The model comes from the chain rather than a hard-coded name: the free
      // tier meters per model per day, so one exhausted model says nothing
      // about the next.
      const generate = (useSearch: boolean) =>
        withModelFallback(
          model => ai.models.generateContent({
            model,
            ...generationConfig,
            config: { ...generationConfig.config, ...(useSearch ? { tools: [{ googleSearch: {} }] } : {}) },
          }),
          undefined,
          // Search quota is one allowance for the project, not one per model.
          useSearch,
        );

      let response;
      let grounded = true;
      /*
        Why the search did not happen, in the answer.

        「為什麼連不上搜尋」 — the card said it had fallen back and could not say
        why, so the only way to find out was to ask someone with the server
        logs. A day's search allowance running out and the service being down
        are different situations for the traveller: one is worth retrying
        tomorrow, the other in a minute.
      */
      let ungroundedReason: "quota" | "error" | undefined;
      try {
        response = await generate(true);
      } catch (groundedError) {
        ungroundedReason = isQuotaError(groundedError) ? "quota" : "error";
        console.warn("Grounded activity-plan lookup failed; retrying without search.", {
          reason: ungroundedReason,
        });
        grounded = false;
        response = await generate(false);
      }

      const parsed = JSON.parse(response.text?.trim() || '{"options":[]}');
      const rawOptions = (Array.isArray(parsed.options) ? parsed.options : []).slice(0, 3);

      /** The venue as the map service knows it, never as the model spelled it. */
      const resolvePlace = async (name: string) => {
        if (!mapsKey || !name) return null;
        try {
          const lookup = await billedFetch("https://places.googleapis.com/v1/places:searchText", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Goog-Api-Key": mapsKey,
              "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri,places.websiteUri,places.priceLevel,places.priceRange",
            },
            body: JSON.stringify({ textQuery: `${name} ${destination}`.trim(), languageCode: "zh-TW", maxResultCount: 1 }),
            signal: AbortSignal.timeout(10_000),
          });
          if (!lookup.ok) return null;
          const payload = await lookup.json() as { places?: Array<Record<string, any>> };
          const place = payload.places?.[0];
          if (!place?.location) return null;
          return {
            placeId: place.id as string | undefined,
            name: (place.displayName?.text as string | undefined) || name,
            address: place.formattedAddress as string | undefined,
            latitude: place.location.latitude as number,
            longitude: place.location.longitude as number,
            mapsUrl: place.googleMapsUri as string | undefined,
            websiteUrl: place.websiteUri as string | undefined,
            // The venue's own price band, as the map service holds it. Not the
            // plan's total — but it is a real figure from a real source, which
            // beats showing nothing every time the search quota is spent.
            priceLevel: place.priceLevel as string | undefined,
            priceRange: place.priceRange
              ? {
                  currency: place.priceRange.startPrice?.currencyCode || place.priceRange.endPrice?.currencyCode,
                  start: place.priceRange.startPrice?.units ? Number(place.priceRange.startPrice.units) : undefined,
                  end: place.priceRange.endPrice?.units ? Number(place.priceRange.endPrice.units) : undefined,
                }
              : undefined,
          };
        } catch { return null; }
      };

      /** Measured, never estimated. Absent when routing cannot answer. */
      const travelMinutes = async (lat: number, lng: number): Promise<number | undefined> => {
        if (!mapsKey || !hasOrigin) return undefined;
        try {
          const route = await billedFetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Goog-Api-Key": mapsKey, "X-Goog-FieldMask": "routes.duration" },
            body: JSON.stringify({
              origin: { location: { latLng: { latitude: originLatitude, longitude: originLongitude } } },
              destination: { location: { latLng: { latitude: lat, longitude: lng } } },
              travelMode: "DRIVE",
            }),
            signal: AbortSignal.timeout(10_000),
          });
          if (!route.ok) return undefined;
          const data = await route.json() as { routes?: Array<{ duration?: string }> };
          const seconds = data.routes?.[0]?.duration ? Number(data.routes[0].duration.replace(/s$/, "")) : NaN;
          return Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds / 60) : undefined;
        } catch { return undefined; }
      };

      const options = await Promise.all(rawOptions.map(async (option: any, index: number) => {
        const resolved = await resolvePlace(typeof option?.mainPlaceName === "string" ? option.mainPlaceName.trim() : "");
        const minutes = resolved ? await travelMinutes(resolved.latitude, resolved.longitude) : undefined;
        const resolvedName = resolved?.name || "";

        const items = (Array.isArray(option?.items) ? option.items : [])
          .map((item: any) => {
            const named = typeof item?.placeName === "string" ? item.placeName.trim() : "";
            // Identity attaches only where the map service confirmed this exact
            // venue. A name that merely looks similar earns no placeId.
            const isMainVenue = Boolean(
              resolved && named && (named === resolvedName || named.includes(resolvedName) || resolvedName.includes(named)),
            );
            return {
              time: typeof item?.time === "string" ? item.time.trim() : "",
              title: typeof item?.title === "string" ? item.title.trim() : "",
              placeName: isMainVenue ? resolvedName : named || undefined,
              type: ["ACTIVITY", "FOOD", "TRANSPORT", "HOTEL"].includes(item?.type) ? item.type : "ACTIVITY",
              dayOffset: Number.isFinite(item?.dayOffset) ? Math.max(0, Math.round(item.dayOffset)) : 0,
              durationMinutes: Number.isFinite(item?.durationMinutes) ? Math.round(item.durationMinutes) : undefined,
              notes: typeof item?.notes === "string" ? item.notes.trim() || undefined : undefined,
              ...(isMainVenue
                ? {
                    placeId: resolved!.placeId,
                    address: resolved!.address,
                    latitude: resolved!.latitude,
                    longitude: resolved!.longitude,
                  }
                : {}),
            };
          })
          .filter((item: any) => item.title && /^\d{1,2}:\d{2}$/.test(item.time));

        // Derived from the schedule, not taken from the model. Asked inside a
        // ten-day trip it answered "10 天" for a plan whose items all sat on one
        // day — which is the trip's length, not the plan's, and it turned the
        // one column that distinguishes the options into noise. The items are
        // what actually gets inserted, so they decide.
        const durationDays = items.length > 0
          ? Math.max(...items.map((item: any) => item.dayOffset)) + 1
          : 1;

        const budget = option?.budget;
        const hasBudget = Boolean(
          grounded && budget && Number.isFinite(budget.min) && Number.isFinite(budget.max) && typeof budget.currency === "string",
        );

        return {
          id: `${requestId}-opt-${index + 1}`,
          title: typeof option?.title === "string" ? option.title.trim() : "",
          // Prose is held to the same rule as the budget field. A card that
          // says 價格需確認 and a sentence beside it quoting 4,500 台幣 are
          // the same screen, and the traveller budgets against the sentence.
          whyItFits: (hasBudget
            ? (typeof option?.whyItFits === "string" ? option.whyItFits.trim() : "")
            : stripPriceClaims(typeof option?.whyItFits === "string" ? option.whyItFits.trim() : "")) || "",
          tradeoff: hasBudget
            ? (typeof option?.tradeoff === "string" ? option.tradeoff.trim() || undefined : undefined)
            : stripPriceClaims(typeof option?.tradeoff === "string" ? option.tradeoff.trim() || undefined : undefined),
          durationDays,
          characteristics: Array.isArray(option?.characteristics)
            ? option.characteristics.filter((value: unknown) =>
                ["easiest", "best_fit", "fuller", "lower_budget", "premium", "overnight"].includes(value as string))
            : [],
          logistics: {
            originLabel: destination || undefined,
            travelMinutesEachWay: minutes,
            burden: minutes === undefined ? undefined : minutes <= 60 ? "low" : minutes <= 150 ? "medium" : "high",
          },
          budget: hasBudget ? { min: Math.round(budget.min), max: Math.round(budget.max), currency: budget.currency.trim() } : undefined,
          budgetConfidence: hasBudget ? "verified" : "unverified",
          // Cross-checked against the schedule rather than trusted as written.
          // The model fills these two fields separately, so a plan could open
          // by collecting a rental car and never mention booking one — the
          // same failure as durationDays, in a field a traveller acts on.
          preparation: markDepartureTiming(withRequiredPreparation(
            items,
            (Array.isArray(option?.preparation) ? option.preparation : [])
              .map((task: any) => ({
                name: typeof task?.name === "string" ? task.name.trim() : "",
                canBeHumanAssisted: task?.canBeHumanAssisted === true,
              }))
              .filter((task: any) => task.name),
            5,
            /*
              Places that cannot be walked into. 「若很熱門就要放進去行前規劃中」.

              Read from the curated catalogue, which is local — no request per
              stop — so every place on the plan can be asked rather than only
              the main venue. A keyword rule reads the words on a schedule and
              catches the categories somebody thought to list; this reads the
              place itself.
            */
            advanceBookingPlaces(items.map((item: any) => String(item?.placeName || item?.title || ""))),
          )),
          items,
          mapsUrl: resolved?.mapsUrl,
          websiteUrl: resolved?.websiteUrl,
          venuePrice:
            resolved?.priceRange?.currency && (resolved.priceRange.start || resolved.priceRange.end)
              ? {
                  venueName: resolved.name,
                  currency: resolved.priceRange.currency,
                  start: resolved.priceRange.start,
                  end: resolved.priceRange.end,
                }
              : undefined,
        };
      }));

      // Only pages the search step actually returned.
      const sources = (((response as any).candidates?.[0]?.groundingMetadata?.groundingChunks || []) as any[])
        .map((chunk) => ({ title: chunk.web?.title as string | undefined, url: chunk.web?.uri as string | undefined }))
        .filter((source) => source.url)
        .slice(0, 5);

      // The intro frames the whole set, so it may keep a figure only if some
      // plan in that set actually has a verified one behind it.
      const anyVerified = options.some((option: any) => option.budgetConfidence === "verified");
      const introText = typeof parsed.intro === "string" ? parsed.intro.trim() : undefined;

      res.json({
        requestId,
        intro: anyVerified ? introText : stripPriceClaims(introText),
        options: options.filter((option: any) => option.title && option.items.length > 0),
        grounded,
        ungroundedReason,
        sources,
      });
    } catch (error: any) {
      const status = error?.status ?? error?.response?.status;
      const exhausted = error?.code === "RESOURCE_EXHAUSTED" || error?.message?.includes("RESOURCE_EXHAUSTED");
      /*
        Say what failed, not just whether it was quota.

        This logged a single boolean and answered 「現在查不到資料」 for every
        cause, which is the same shape the weather endpoint had: the one fact
        that names the repair is destroyed by the error path, so a quota
        refusal, an auth failure and a parse error are indistinguishable in
        production. `upstream` is diagnostic only — the traveller still reads
        the same sentence, because a status code is not something they can act
        on.
      */
      const upstream = [
        status ? `status ${status}` : "",
        error?.code ? `code ${error.code}` : "",
        typeof error?.message === "string" ? error.message.slice(0, 200) : "",
      ].filter(Boolean).join(" | ") || "unknown";
      console.warn("Activity plan generation failed", { exhausted: Boolean(exhausted || status === 429), upstream });
      // Nobody can name a beginner-friendly resort without looking it up, so
      // there is no honest offline fallback to fall back to here.
      res.status(502).json({ error: "現在查不到資料，稍後再試一次。", upstream });
    }
  });

  app.post("/api/preparation-suggestions", async (req, res) => {
    const context = typeof req.body?.context === "string" ? req.body.context.trim() : "";
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({ error: "Preparation suggestion service is not configured." });
      return;
    }
    if (!context) {
      res.status(400).json({ error: "A valid trip context is required." });
      return;
    }
    if (context.length > 8000) {
      res.status(400).json({ error: "Preparation context is too long." });
      return;
    }

    try {
      const ai = new GoogleGenAI({ apiKey });
      const generationConfig = {
          // The user's own question is the brief, not a hint. Sweeping every
          // category returned the same nine-item starter list whatever was
          // asked — someone who says 「非常怕冷」 got told to buy travel
          // insurance and apply for a visa, and stopped trusting the feature.
          contents: `${factsPreamble({ interfaceLanguage: interfaceLanguageOf(req) })}以下是一趟旅程的資料，最後一行是使用者實際提出的問題或情況：\n\n${context}\n\n請**只針對使用者提出的問題或情況**，給 3 到 6 個具體的出發前準備待辦。\n\n規則：\n- 每一則都必須是為了回應使用者那句話而存在；跟它無關的一律不要給。\n- 不要為了湊類別而補上機票、住宿、保險、簽證、eSIM 等通用項目，除非使用者的問題確實牽涉到它。\n- 能具體就具體：與目的地當季條件、使用者描述的狀況直接相關。\n- reason 要說明「為什麼這件事能解決使用者說的問題」。\n- 不要假設使用者已經預訂或完成任何事。\n- 每則是可加入 checklist 的簡短待辦。\n- 若旅人分享區塊有內容，可以引用其中與問題相關的經驗，並把用到的貼文編號放進 postRefs。旅人的經驗是個人見聞，不等於官方規定；與官方資訊衝突時以官方為準，也不要把單一貼文的說法寫成通則。\n- 如果使用者的問題需要在當地買或租東西，另外給 placeQueries：0 到 3 句地圖搜尋用的字串，格式是「城市 店家類型」，例如「釜山 滑雪用品店」。不要在 placeQueries 裡寫店名——實際店家由地圖服務提供，不要自己想。\n\n只回傳 JSON。`,
          config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              suggestions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    item: { type: Type.STRING },
                    reason: { type: Type.STRING },
                  },
                  required: ["item", "reason"],
                },
              },
              placeQueries: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              postRefs: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ["suggestions"],
          },
        },
      } as const;
      // Search-grounded first, like the travel-rules lookup: advice about a
      // place changes, and a model answering from memory cannot know that a
      // shop closed or a pass was withdrawn. Ungrounded is the fallback, not
      // the default, and the answer says which one it was.
      const generatePreparation = (grounded: boolean, model: string) =>
        ai.models.generateContent({
          model,
          ...generationConfig,
          config: {
            ...generationConfig.config,
            ...(grounded ? { tools: [{ googleSearch: {} }] } : {}),
          },
        });

      let response;
      let grounded = true;
      try {
        response = await withModelFallback(model => generatePreparation(true, model));
      } catch (groundedError) {
        console.warn("Grounded preparation lookup failed; retrying without search.", groundedError);
        grounded = false;
        // No third attempt on a named model: the chain has already tried every
        // one of them, so this was a repeat of the last thing that failed.
        response = await withModelFallback(model => generatePreparation(false, model));
      }

      // Only URLs the search step actually returned. A model-written link is
      // a plausible-looking guess, and a citation that 404s is worse than none.
      const sources = (((response as any).candidates?.[0]?.groundingMetadata?.groundingChunks || []) as any[])
        .map((chunk) => ({
          title: chunk.web?.title as string | undefined,
          url: chunk.web?.uri as string | undefined,
        }))
        .filter((source) => typeof source.url === "string")
        .slice(0, 5);

      const raw = response.text?.trim();
      if (!raw) {
        res.json({ suggestions: [], placeQueries: [], postRefs: [], sources, grounded });
        return;
      }
      const data = JSON.parse(raw.replace(/```json|```/g, "").trim());
      res.json({
        suggestions: Array.isArray(data.suggestions) ? data.suggestions : [],
        placeQueries: Array.isArray(data.placeQueries)
          ? data.placeQueries.filter((query: unknown) => typeof query === "string" && query.trim()).slice(0, 3)
          : [],
        postRefs: Array.isArray(data.postRefs)
          ? data.postRefs.filter((id: unknown) => typeof id === "string" && id.trim()).slice(0, 5)
          : [],
        sources,
        grounded,
      });
    } catch (error) {
      console.error("Preparation suggestion request failed:", error);
      res.status(502).json({ error: "Preparation suggestion service is unavailable." });
    }
  });

  /*
    The trip days a plan may still be made for.

    「ai排行程會排到已經失效的日期，要讓他先跟本機對時間再排行程」. The model was given
    the trip's own dates and nothing about which of them had already been lived,
    so on the 4th it was still filling the 2nd. `today` is sent by the client,
    because the clock that decides is the one in the traveller's pocket — this
    server may be in another timezone entirely.
  */
  const plannableTripDates = (startDate: string, endDate: string, today: unknown): string[] => {
    const dates = enumerateTripDates(startDate, endDate);
    return typeof today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(today)
      ? dates.filter(date => date >= today)
      : dates;
  };

  app.post("/api/itinerary-proposals", async (req, res) => {
    const input = req.body;
    if (!input || typeof input.startDate !== "string" || typeof input.endDate !== "string") { res.status(400).json({ error: "Trip dates are required." }); return; }
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) { res.status(503).json({ error: "Itinerary planning service is not configured." }); return; }

    // Adjustment of an itinerary that already has items. Branches ahead of the
    // creation path because it is the one mode where an empty `selections` list is
    // legitimate: the user may just want their current plan reordered.
    if (input.adjustmentMode === "add" || input.adjustmentMode === "fill" || input.adjustmentMode === "reorder" || input.adjustmentMode === "replan") {
      const mode = input.adjustmentMode as "add" | "fill" | "reorder" | "replan";
      const existingItinerary = Array.isArray(input.existingItinerary) ? input.existingItinerary : [];
      if (existingItinerary.length === 0) { res.status(400).json({ error: "目前沒有可調整的正式行程。" }); return; }
      /*
        The flights are anchored first and everything else is placed after them:
        「當我輸入航班資訊時 行程表就應該先錨定」. A day's floor is the end of its
        last hard-timed travel item, which on arrival day is the flight.
      */
      const anchorSchedule = fixedAnchorScheduleFromSnapshot(existingItinerary as Array<Record<string, any>>);
      const dayFloors = earliestFreeStartByDate(anchorSchedule);
      // The day they fly home ends when they leave for the airport, so that day
      // gets a ceiling rather than a floor.
      const dayCeilings = latestFreeStartByDate(anchorSchedule);
      const windowLines = [
        ...Object.entries(dayFloors).map(([date, time]) => `${date}：${time} 之後才有空（當天航班到那時才結束）`),
        ...Object.entries(dayCeilings).map(([date, time]) => `${date}：${time} 之前，那個時間就要出發去機場了`),
      ].sort();
      const floorBlock = windowLines.length > 0
        ? `\n\n【1b. 每一天可以安排行程的時間範圍（由當天航班推算，不可違反）】\n${windowLines.join("\n")}\n範圍以外的時間都還在機場、飛機上或已經離境。絕對不要在那些時段安排行程，也不要重複產生抵達機場、入境通關、領行李、辦理入住這類項目——系統已經依航班自動放進去了。`
        : "";
      /*
        What day it is, where the traveller is.

        Without this the model reasons about a trip in the abstract and puts
        things on days that have already gone. Phrased as a fact rather than a
        rule because that is what it is; the rule follows it.
      */
      const remainingDates = plannableTripDates(input.startDate, input.endDate, input.today);
      const todayBlock = typeof input.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.today)
        ? `\n今天是 ${input.today}。${remainingDates.length > 0
          ? `這趟旅程還剩下 ${remainingDates.join("、")} 可以安排，${input.today} 以前的日期已經過去了，絕對不要安排任何行程到那些天。`
          : "這趟旅程的日期都已經過去了，不要再安排新的行程。"}`
        : "";
      const selections = Array.isArray(input.selections) ? input.selections : [];
      const model = "gemini-3-flash-preview";
      const planningPreferences = typeof input.planningPreferences === "string"
        ? input.planningPreferences.trim().slice(0, 1200)
        : "";

      // What each mode is allowed to emit. This is guidance only: the client
      // re-enforces it in normalizeItineraryAdjustment and again on apply, so a
      // model that ignores this text still cannot delete anything it may not.
      const MODE_RULES = {
        add: `模式：補充行程。
你「只能」回傳 type 為 "add" 的變更。
嚴禁回傳 move、update 或 remove：既有行程的日期、時間與內容一律保持原樣。
找出目前行程中合理的空檔再加入，不要把任何一天塞得太滿，新增的地點要和前後既有項目在地理上相近。
無論哪一種模式，isPinned 為 true 的項目都不可以被移動、刪除、改時間或改地點。`,
        fill: `模式：把空白的日子排滿。
你「只能」回傳 type 為 "add" 的變更。
嚴禁回傳 move、update 或 remove：既有行程一個都不會被動到，航班、住宿與使用者固定的項目全部原封不動。

這個模式的任務是「安排」，不是「補充」。
你「必須」自己提出適合這個目的地的知名景點、市場、海灘、觀景點與餐廳，不要等使用者給你地點。
【3b】的收藏清單是空的時候，那代表使用者還沒挑，不代表你沒有東西可以排——請直接用你對這個城市的既有知識規劃。
絕對不要因為「沒有可引用的收藏地點」就不排，也不要回傳空的一天並叫使用者自己加。
只提出真實存在、觀光客找得到的地點，並用它慣用的正式名稱；不確定是否存在的就不要放。

【3】的 unplannedDates 是目前整天只有航班與住宿、等於還沒安排的日子。
請把 unplannedDates 裡的「每一天」都排成一個完整可執行的一天，每天 3 到 5 個地點，不要只加一兩個就交差。
每一天都要有自己的主題與地理範圍：同一天的地點集中在同一區，不同天去不同區域，不要讓使用者每天橫跨整個城市。

排每一天的時候：
- 從【2】裡那一天的航班與住宿讀出這一天實際可用的時間。抵達當天只排下午與晚上，離開當天只排退房前，不要安排在飛機起飛之後。
- 住宿的位置就是每天的起點和終點，動線要從那裡出發、回得去。
- 用餐時段要排到食物，不要整天只有景點。
- 沒有被指派的空白日子要在 warnings 說明原因，不要無聲略過。

無論哪一種模式，isPinned 為 true 的項目都不可以被移動、刪除、改時間或改地點。`,
        reorder: `模式：重新安排路線。
你可以回傳 type 為 "move"、"update"、"add" 的變更。
嚴禁回傳 remove：使用者目前想去的每一個地點都必須留下來，只能改日期、改時間、改順序。
把地理上相近的地點安排在同一天、相鄰的時段，減少來回移動。
無論哪一種模式，isPinned 為 true 的項目都不可以被移動、刪除、改時間或改地點。`,
        replan: `模式：重新規劃。
你可以回傳 type 為 "add"、"move"、"update"、"remove" 的變更。
刪除必須非常克制，而且每一個 remove 都要在 reason 寫清楚為什麼建議拿掉；使用者會先看到再決定。
無論哪一種模式，isPinned 為 true 的項目都不可以被移動、刪除、改時間或改地點。`,
      } as const;

      /*
        The places the traveller just ticked and that are not in the plan yet.

        「我勾了好幾個行程想要請 AI 放入 幫我重排。結果 AI 完全沒有幫我想辦法」 —
        `unusedInspirationIds` is computed for exactly this and then only ever
        appeared in a glossary line explaining what the field means. Nothing
        asked the model to *act* on it, so ticking a place said nothing: the
        strongest statement of intent this screen can produce reached the model
        as an unexplained list of ids.

        Named here, and stated as the task. Left out of 「把空白的日子排滿」,
        which already has its own instruction to plan whole days.
      */
      /*
        The trip's own areas, named, with what is in each.

        「我覺得 AI 要有一個概念是 同一區域的可以安排同一天」. The prompt has always
        said 「同一天的地點集中在同一區」 and then left the model to work out what
        counts as one area from a list of coordinates. It is the same gap as the
        ticked places: the app computes this and never says it.

        So the areas go in by name, from `clusterSavedPlaces` — the same
        clusterer the collection screen and the day summary read, so the AI, the
        headings and the colours cannot disagree about what 「一區」 is. A ward
        decides an area before distance does; see that file.
      */
      const areaBlock = (() => {
        const places = [
          ...((input.existingItinerary || []) as Array<Record<string, unknown>>).map((item, index) => ({
            id: `plan-${index}`,
            placeName: String(item.location || item.title || ""),
            latitude: typeof item.latitude === "number" ? item.latitude : undefined,
            longitude: typeof item.longitude === "number" ? item.longitude : undefined,
            formattedAddress: typeof item.address === "string" ? item.address : undefined,
          })),
          ...(selections as Array<Record<string, unknown>>).map((entry, index) => ({
            id: `pick-${index}`,
            placeName: String(entry.placeName || ""),
            latitude: (entry.coordinates as { latitude?: number } | undefined)?.latitude,
            longitude: (entry.coordinates as { longitude?: number } | undefined)?.longitude,
            formattedAddress: typeof entry.address === "string" ? entry.address : undefined,
            district: typeof entry.district === "string" ? entry.district : undefined,
          })),
        ].filter(place => place.placeName);

        const { clusters } = clusterSavedPlaces(places, undefined, input.destinationCountry);
        const named = clusters
          .filter(cluster => cluster.places.length > 0)
          .map(cluster => `・${cluster.label}：${cluster.places.map(place => place.placeName).join("、")}`);
        if (named.length < 2) return "";
        return `\n\n【3d. 這趟旅程的地理分區（系統算的，不要自己重新判斷）】\n${named.join("\n")}\n同一區的地點安排在同一天、相鄰的時段；不同區的分到不同天。\n一天之內最多跨兩區，而且要有理由（例如順路、或那一區只有一個地點）。\n不在上面清單裡的地點，用你自己對這座城市的了解判斷它屬於哪一區。`;
      })();

      const wantedNames = (() => {
        const unused = new Set(Array.isArray(input.analysis?.unusedInspirationIds) ? input.analysis.unusedInspirationIds : []);
        if (unused.size === 0) return [] as string[];
        return (selections as Array<{ placeName?: string; inspirationIds?: string[] }>)
          .filter(entry => (entry.inspirationIds || []).some((id: string) => unused.has(id)))
          .map(entry => (entry.placeName || "").trim())
          .filter(Boolean);
      })();
      const wantedBlock = wantedNames.length > 0 && mode !== "fill"
        ? `\n\n【3c. 使用者剛剛勾選、指定要排進行程的地點（${wantedNames.length} 個）】\n${wantedNames.join("、")}\n這是使用者這次最明確的要求：請把這些地點「全部」排進行程，每一個都要有自己的 add，並依【3b】填好 sourceInspirationIds。\n但「全部排進去」不等於「排在同一天」：先依【3d】的分區把它們分配到不同日子，同一區的才放同一天。為了一次排完而把三個區塞進一天，是這次最不該出現的結果。\n排進去之後要顧動線——同一天的放在相鄰時段，必要時連帶 move 既有項目讓那一天順。\n如果其中有地點真的排不進去（天數不夠、地點太遠、與固定行程衝突），仍然要排進其他的，並在 warnings 逐一說明哪一個沒排、為什麼。不要安靜地略過。`
        : "";

      const preferenceBlock = planningPreferences
        ? `\n\n【4. 使用者這次想怎麼調整（自由文字）】\n"""\n${planningPreferences}\n"""\n這是高優先度的調整指示。請照著調整出發時間、每天的密度、交通方式與活動類型。\n它仍必須服從旅程日期、地理位置、既有地點識別與模式規則；做不到就盡力接近並在 warnings 說明，不要假裝已經滿足。\n這段文字「不會」賦予任何地點收藏靈感的身分：因為這段話而加入的地點，sourceInspirationIds 一律是空陣列。`
        : "";

      /**
       * The day this request is planning, when there is exactly one.
       *
       * Filling a week is split into one request per day. The first two models
       * in the chain spend their daily allowance early, so the model that
       * actually answers is usually a `-lite` one — and asked to plan six days
       * from a prompt this long it returned a single change with no place name
       * on it. One day is a task that size of model can finish.
       *
       * It also fails better: a day that comes back empty costs that day, not
       * the whole week.
       */
      const configFor = (focusDate: string | null, plannedElsewhere: string[] = []) => {
      // Each day is planned in its own request, so no day can see what the
      // others were given. Left to themselves both days opened at 海雲臺海水浴場
      // and closed at The Bay 101 — a correct answer to "plan one day in
      // Busan", produced twice. This is how the request carries the trip.
      const alreadyBlock = plannedElsewhere.length > 0
        ? `\n\n【0b. 這趟旅程其他日子已經排了這些地點，絕對不要重複】\n${plannedElsewhere.join("、")}\n請安排不同區域、不同類型的地點。`
        : "";
      const focusBlock = focusDate
        ? `\n\n【0. 這次只規劃這一天：${focusDate}】\n只回傳 toDate 等於 ${focusDate} 的 add，其他日子這次完全不要碰。把這一天排成完整的一天：3 到 5 個地點，含用餐。${alreadyBlock}`
        : "";
      return {
        contents: `${factsPreamble({ interfaceLanguage: interfaceLanguageOf(req) })}使用者這趟旅程「已經有正式行程」了。請先讀懂目前的安排，再提出調整建議。不要當成空白行程重排。${focusBlock}

【1. 旅程事實】
只能使用 ${input.startDate} 到 ${input.endDate} 之間的日期。目的地：${input.destination || ""}${input.destinationCountry ? `（${input.destinationCountry}）` : ""}。共 ${input.durationDays || "未知"} 天。${todayBlock}${floorBlock}

【2. 目前的正式行程（這是事實，不是建議）】
${JSON.stringify(existingItinerary)}
每個項目的 id 是穩定識別碼。要更動既有項目時，existingItemId 必須原封不動使用這裡的 id。
locked 為 true 的項目（航班錨點、已連結支出、固定行程）完全不能被 move、update 或 remove。
fixedEvent 為 true 的項目是硬性時間限制（航班、火車、訂位、已購票活動）：其他行程必須繞開它，絕對不要在它的時段安排觀光，也不要提議更改它的時間。
accommodation 為 true 的項目是入住／退房：它是每天動線的起點與終點，讀它來決定當天的活動範圍，但它本身不是當天的行程內容。
isPinned 為 true 的項目是使用者親手固定的錨點，在所有模式（補充行程、重新安排路線、重新規劃）都是硬性限制：不可以移動它、不可以刪除它、不可以更改它的時間、不可以更改它的地點。請把它當成固定錨點，安排周邊的其他行程來配合它。

【3. 系統對目前行程的分析】
${JSON.stringify(input.analysis || {})}
emptyDates 是完全沒有安排的日子；unplannedDates 是整天只有航班與住宿、實際上還沒安排任何行程的日子（包含 emptyDates）；crowdedDates 是已經太滿的日子；untimedItemIds 是沒有時間的項目；tightTransitions 是前後太趕的銜接；longHops 是同一天相隔太遠的移動；unusedInspirationIds 是使用者收藏了但還沒排進行程的地點。

【3b. 使用者已收藏並挑選、可供參考的地點】
${JSON.stringify(selections)}${areaBlock}${wantedBlock}${preferenceBlock}

【5. 模式規則（最重要）】
${MODE_RULES[mode]}

回傳規則：
1. 只回傳「變更」，不要回傳整份重排後的行程。沒有要動的項目就不要出現在 changes 裡。
2. move / update / remove 必須帶 existingItemId，而且只能用【2】裡出現過的 id。絕對不要用地點名稱指認項目。
3. 不要重複建議目前行程已經有的地點。
4. 每一筆 add 都「必須」帶 toDate，而且只能是 ${plannableTripDates(input.startDate, input.endDate, input.today).join("、") || "旅程範圍內的日期"} 其中之一，並帶 toTime。沒有日期的建議使用者無法採用，會被系統丟棄。已經過去的日期不在這個清單裡，排進去的建議沒有人能照著走。
5. add 的項目若來自【3b】的收藏地點，sourceInspirationIds 必須原封不動使用該地點的 inspirationIds；否則一律是空陣列。
6. 不要捏造 placeId 或座標；地點識別由系統自行帶入。
6b. placeName 必須是「那家店／那個景點自己的正式名稱」，就是地圖上查得到、招牌上寫的那一個。
絕對不要用描述或分類當名稱，例如「廣安里海景早午餐咖啡廳」「海雲台知名烤肉店」「當地人推薦的市場小吃」——這種名字地圖查不到，系統會找不到地址、照片與營業資訊，使用者收到的就是一張空白卡片。
如果你沒辦法明確說出一家真實存在的店名，就換一個你說得出名字的地點，或者乾脆不要提這一筆，並在 warnings 說明。寧可少給一個建議，也不要給一個查不到的名字。
6d. 使用者可能給你社群連結（Instagram、小紅書等）、品牌名或只是一句描述。請用搜尋找出它在這個目的地實際存在的門市／店家，並在**同一個品牌有多家分店時，挑與當天其他行程地理上最接近的那一家**，placeName 要寫那家分店的正式全名（含分店名，例如「○○ 新世界百貨 Centum City 店」）。
找不到實際門市就不要硬排，在 warnings 說明查不到，並請使用者自己確認。
6c. 每一筆變更都必須填 placeName：add 填你建議的新地點真實店名，move/update/remove 填【2】裡那個既有項目現在的名稱。這個欄位是必填，沒有它的變更會被丟掉。
7. 每一筆變更都要在 reason 寫一句簡短理由。
8. summary 寫一兩句話，說明這次調整的整體想法。
9. update 只能改停留時間與備註，**改不了地點名稱**。所以絕對不要在 summary 或 reason 宣稱你「修正了地點名稱」「更新為具體店家」——你做不到，那句話只會是假的。
10.【2】裡如果有既有項目的名稱是描述而不是店名（例如「廣安里海景早午餐咖啡廳」「知名烤肉店」），那一筆在地圖上查不到，使用者手上是一張沒有地址與照片的空白卡片。
**不要為了替換它而 remove 它。** 你沒有可靠的方式在同一次回應裡補上替代地點，只 remove 不補，使用者就是平白少一筆行程。
請在 warnings 用一句話指出那一筆的名稱查不到、需要換成真實店名，然後照常安排其他部分。使用者的畫面上會有換地點的按鈕。
只回傳 JSON。`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              changes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    type: { type: Type.STRING },
                    existingItemId: { type: Type.STRING },
                    // Required of every change, including move/update/remove,
                    // where it simply repeats the existing item's name. Nested
                    // inside proposedItem it was optional, and 「重新規劃」 came
                    // back with four adds carrying no place at all — dropped on
                    // arrival, under a summary claiming the request was handled.
                    placeName: { type: Type.STRING },
                    toDate: { type: Type.STRING },
                    toTime: { type: Type.STRING },
                    durationMinutes: { type: Type.NUMBER },
                    note: { type: Type.STRING },
                    reason: { type: Type.STRING },
                    proposedItem: {
                      type: Type.OBJECT,
                      properties: {
                        placeName: { type: Type.STRING },
                        suggestedStartTime: { type: Type.STRING },
                        durationMinutes: { type: Type.NUMBER },
                        note: { type: Type.STRING },
                        sourceInspirationIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                      },
                      required: ["placeName", "suggestedStartTime", "sourceInspirationIds"],
                    },
                  },
                  // In the two add-only modes every change must carry a place
                  // and a day, so the schema says so. With only `type`
                  // required, a `-lite` model legally returned
                  // `{type:'add', toTime:'22:45 N/A (Late Night Snack)'}` —
                  // no proposedItem at all, the place name stuffed into the
                  // time. Prompt wording did not move it; this did.
                  required: mode === "add" || mode === "fill"
                    ? ["type", "placeName", "toDate", "proposedItem"]
                    : ["type", "placeName"],
                },
              },
              warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ["changes"],
          },
        },
      } as const;
      };

      const tripDates = enumerateTripDates(input.startDate, input.endDate);
      /**
       * The days this run has to plan, one request each.
       *
       * Only `fill` fans out. The other modes reason across the whole trip —
       * 重新安排路線 moves an item from Thursday to Tuesday, which a per-day
       * request cannot see — so splitting them would break what they are for.
       */
      const focusDates: Array<string | null> = mode === "fill"
        ? (Array.isArray(input.analysis?.unplannedDates) ? input.analysis.unplannedDates : [])
            .filter((date: unknown): date is string => typeof date === "string" && tripDates.includes(date))
            .slice(0, 10)
        : [null];
      if (focusDates.length === 0) focusDates.push(null);

      let attemptedModel = model;
      try {
        const ai = new GoogleGenAI({ apiKey });
        // The shared chain rather than a second model of its own.
        //
        // Two models is one transient failure away from nothing: the primary
        // was out of quota, the fallback answered 502, and the whole request
        // was lost. The chain carries four, each with its own daily allowance
        // and its own retry, and records which one answered so the error
        // message can still name it.
        /**
         * Grounded first, on every model in the chain.
         *
         * Without search this route answers from the model's own memory, so an
         * Instagram handle is either guessed at or handed back as 「請自行確認
         * 分店地址」 — and 「哪家分店最近」 cannot be answered at all. Search is
         * not available on every model and can fail on its own, so the whole
         * chain is retried without it rather than losing the request.
         */
        const runOne = async (focusDate: string | null, plannedElsewhere: string[]) => {
          const attempt = (grounded: boolean) => withModelFallback(candidate => {
            attemptedModel = candidate;
            const request = configFor(focusDate, plannedElsewhere);
            return ai.models.generateContent({
              model: candidate,
              ...request,
              config: { ...request.config, ...(grounded ? { tools: [{ googleSearch: {} }] } : {}) },
            });
          });
          let response;
          try {
            response = await attempt(true);
          } catch (error) {
            console.warn("Itinerary adjustment: grounded attempt failed, retrying without search", error instanceof Error ? error.message : error);
            response = await attempt(false);
          }
          const raw = response.text?.trim();
          if (!raw) throw new Error("empty");
          return JSON.parse(raw.replace(/```json|```/g, "").trim());
        };

        // Sequential, not parallel. Six simultaneous calls to one free-tier
        // key is how a per-minute limit gets hit, and a 429 partway through
        // would cost the days that had not started yet.
        const results: Array<{ focusDate: string | null; data: any } | { focusDate: string | null; failed: true }> = [];
        const plannedElsewhere: string[] = [];
        for (const focusDate of focusDates) {
          try {
            const data = await runOne(focusDate, plannedElsewhere);
            (Array.isArray(data.changes) ? data.changes : []).forEach((change: any) => {
              const name = change?.proposedItem?.placeName;
              if (typeof name === "string" && name.trim()) plannedElsewhere.push(name.trim());
            });
            results.push({ focusDate, data });
          } catch (error) {
            // One bad day is not a failed request — unless every day failed,
            // which falls through to the error handler below.
            if (focusDates.length === 1) throw error;
            console.error(`Itinerary fill failed for ${focusDate}:`, error);
            results.push({ focusDate, failed: true });
          }
        }
        const succeeded = results.filter((entry): entry is { focusDate: string | null; data: any } => !("failed" in entry));
        if (succeeded.length === 0) { res.json({ changes: [], warnings: ["AI 沒有回傳可檢視的調整建議。"] }); return; }

        // Checked rather than passed straight through. An add with no day is a
        // suggestion the traveller asked to have scheduled, handed back
        // unscheduled — and it reached the screen because nothing here looked.
        const checked = checkProposedChanges(
          succeeded.flatMap(entry => (Array.isArray(entry.data.changes) ? entry.data.changes : [])),
          tripDates,
          dayFloors,
          dayCeilings,
        );
        const failedDates = results
          .filter(entry => "failed" in entry)
          .map(entry => entry.focusDate)
          .filter((date): date is string => Boolean(date));
        res.json({
          summary: succeeded.map(entry => (typeof entry.data.summary === "string" ? entry.data.summary : "")).filter(Boolean).join(" "),
          changes: checked.changes,
          warnings: [
            ...succeeded.flatMap(entry => (Array.isArray(entry.data.warnings) ? entry.data.warnings : [])),
            ...checked.warnings,
            ...(failedDates.length > 0 ? [`${failedDates.join("、")} 這幾天這次沒有排出來，可以再按一次試試。`] : []),
          ],
        });
      } catch (error) {
        const quotaStatus = quotaStatusOf(error);
        if (quotaStatus) {
          console.error("Itinerary adjustment quota/rate limit hit:", error);
          res.status(quotaStatus).json({ error: "AI 行程調整已達用量上限（HTTP 429），請稍後再試。你目前的行程沒有被更動。", provider: "google", model: attemptedModel, status: quotaStatus });
          return;
        }
        console.error("Itinerary adjustment request failed:", error);
        res.status(502).json({ error: "AI 行程調整服務暫時無法使用。你目前的行程沒有被更動。", provider: "google", model: attemptedModel });
      }
      return;
    }

    // Phase 2 canonical planning input. The legacy ItineraryPlanningAssistant
    // posts no `selections`, so it keeps the original contract below untouched.
    if (Array.isArray(input.selections)) {
      const selections = input.selections as Array<Record<string, unknown>>;
      /*
        No selections is a trip, not a mistake.

        This used to answer 400 「請先選擇要排進行程的收藏靈感。」, and the one
        screen that asks a traveller to describe a trip from nothing —
        告訴我你的旅行計畫 — posts exactly that: an empty array, because a trip
        being created has no saved inspiration yet. So 生成我的專屬行程 failed
        for everybody who had not already collected places, which is everybody
        on their first trip.

        The emptiness of the array was never the question. It was only ever
        standing in for 「which caller is this」, and it answered wrongly for
        the caller that mattered most.
      */
      const model = "gemini-3-flash-preview";
      // Trip-wide guidance the user typed. Bounded before it reaches the prompt so a
      // pasted wall of text cannot crowd out the trip facts or the selection rules.
      const planningPreferences = typeof input.planningPreferences === "string"
        ? input.planningPreferences.trim().slice(0, 1200)
        : "";
      // The three inputs stay in separate, labelled blocks: trip facts, saved
      // inspiration, and free-text preferences. Preferences steer scheduling only —
      // a place the model adds because of them is still an untagged AI suggestion.
      const preferenceBlock = planningPreferences
        ? `\n\n【3. 使用者的規劃偏好（使用者自己輸入的自由文字）】\n"""\n${planningPreferences}\n"""\n這段文字是高優先度的排程指示，優先於一般預設排法。請照著調整出發時間、每天的行程密度、交通方式與活動類型。\n但它仍必須服從旅程日期、地理位置、已確定的地點識別與合理的作息；不合理或做不到的要求就盡力接近，並在 warnings 說明，不要假裝已經滿足。\n這段文字「不會」賦予任何地點收藏靈感的身分：因為這段話而加入的地點，sourceInspirationIds 一律是空陣列。`
        : "";
      // The flights already on the itinerary. Without them the model plans the
      // arrival day from the morning and lands the traveller at the destination
      // before their plane has left — 「怎麼會先入境金浦機場再去桃園機場」.
      const fixedSchedule = Array.isArray(input.fixedSchedule)
        ? (input.fixedSchedule as Array<Record<string, unknown>>).filter(entry => typeof entry?.date === "string" && typeof entry?.time === "string").slice(0, 40)
        : [];
      const flightBlock = fixedSchedule.length > 0
        ? `\n\n【1b. 已經確定的航班（不可更動，也不要重複產生）】\n${fixedSchedule.map(entry => `${entry.date} ${entry.time}${entry.durationMinutes ? `（約 ${entry.durationMinutes} 分鐘）` : ""} ${entry.label || "航班"}`).join("\n")}\n這些是既有事實。規則：\n- 當天的活動一律排在當天最後一段航班結束之後，絕對不可以排在航班之前或與航班重疊。\n- 不要再產生抵達機場、入境通關、領行李、前往計程車招呼站、辦理入住／退房這類項目，系統已經依航班與訂房自動放進去了，重複寫就會變成同一天出現兩次。\n- 落地當天與回程當天本來就只剩很少的時間，就排少量、靠近機場或飯店的行程，不要硬塞滿一天。`
        : "";
      /*
        A trip that is already underway.

        Planning is not only done before leaving: 「重新規劃」 gets pressed on the
        third evening. Without today's date the proposal fills the days already
        spent, and the traveller is handed a plan that starts in the past.
      */
      const createRemaining = plannableTripDates(input.startDate, input.endDate, input.today);
      const createTodayBlock = typeof input.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.today)
        ? `\n今天是 ${input.today}。${createRemaining.length > 0
          ? `只剩下 ${createRemaining.join("、")} 可以安排，${input.today} 以前的日期已經過去了，不要安排任何行程到那些天。`
          : "這趟旅程的日期都已經過去了，不要再安排新的行程。"}`
        : "";
      /*
        What the traveller has already chosen, or the fact that they have not.

        Both cases are one prompt with one set of rules. Written as two prompts
        they would drift, and the one nobody is looking at is always the one
        that stops saying what the other says.
      */
      const selectionBlock = selections.length > 0
        ? `【2. 使用者已收藏並挑選的地點與原作者經驗筆記】\n${JSON.stringify(selections)}`
        : "【2. 使用者已收藏並挑選的地點】\n（這趟旅程還沒有任何收藏，整份行程由你依目的地、日期與下面的偏好自己提案。）";
      const selectionRules = selections.length > 0
        ? "1. 每個被挑選的地點都要排進去，而且整份提案中只能出現一次。\n2. 回傳 sourceInspirationIds 時，必須原封不動使用上面每個地點提供的 inspirationIds。\n"
        : "1. 沒有被挑選的地點，所以整份行程由你提案；同一個地點在整份提案中只能出現一次。\n2. 每個項目的 sourceInspirationIds 一律是空陣列。\n";
      const additionRule = selections.length > 0
        ? "你可以加入少量未被收藏的建議地點來補完一天（包含使用者在規劃偏好裡指名想做的活動），但那些項目的 sourceInspirationIds 必須是空陣列。"
        : "每一天都要排滿合理數量的地點，優先放該目的地真正值得去、且符合使用者偏好的地方；使用者在偏好裡指名想做的活動一定要排進去。";

      const generationConfig = {
        contents: `${factsPreamble({ interfaceLanguage: interfaceLanguageOf(req) })}為這趟旅程安排一份行程提案。\n\n【1. 旅程事實】\n只能使用 ${input.startDate} 到 ${input.endDate} 之間的日期。目的地：${input.destination || ""}${input.destinationCountry ? `（${input.destinationCountry}）` : ""}。共 ${input.durationDays || "未知"} 天。${createTodayBlock}${flightBlock}\n\n${selectionBlock}${preferenceBlock}\n\n規則：\n${selectionRules}3. 不要捏造 placeId 或座標；已提供的地點識別由系統自行帶入。\n4. 同一天的地點要地理上相鄰，避免跨城市來回移動。\n5. 每天安排合理數量的活動，並留下合理的移動與用餐時間。\n5a. 【時間最重要】同一天的每個項目都必須有各自不同、依序遞增的 suggestedStartTime，格式 HH:mm。絕對不可以讓同一天的多個活動共用同一個開始時間（例如三個活動都寫 09:00），那不是可以照著走的行程。\n5b. 下一個活動的開始時間 = 前一個活動的開始時間 + 該活動的 durationMinutes + 合理的交通時間（市區內通常 15～45 分鐘，距離越遠越久）。活動之間不可以重疊。\n5c. 每個項目都要填 durationMinutes，用該地點實際合理的停留時間（例如市場 60～90 分鐘、海水浴場 90～120 分鐘、寺廟 60～90 分鐘）。\n5d. 如果使用者在規劃偏好說了幾點才出門，當天第一個活動就不能早於那個時間，後面的活動再依序往後排。\n6. 經驗筆記要影響排程。例如筆記說「傍晚去比較漂亮」就盡量排在下午稍晚或傍晚；說「週末人很多」就在還有其他日期可選時避開週末。筆記是偏好，不是硬性規定，除非它明確寫成硬性限制。\n7. ${additionRule}\n8. note 欄位寫一句簡短理由，說明為什麼排在這個時段。\n9. 不要在任何欄位寫出票價、門票、人均消費這類金額。你沒有查證過現在的價格，寫出來的數字會被當成事實。要提到費用就只說「需要門票」「要先買票」，金額留給使用者自己確認。\n只回傳 JSON。`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              days: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    date: { type: Type.STRING },
                    items: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          placeName: { type: Type.STRING },
                          suggestedStartTime: { type: Type.STRING },
                          durationMinutes: { type: Type.NUMBER },
                          note: { type: Type.STRING },
                          sourceInspirationIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                        },
                        required: ["placeName", "sourceInspirationIds"],
                      },
                    },
                  },
                  required: ["date", "items"],
                },
              },
              warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ["days"],
          },
        },
      } as const;

      let attemptedModel = model;
      try {
        const ai = new GoogleGenAI({ apiKey });
        // Same reasoning as the adjustment endpoint: four allowances and a
        // retry each, instead of two models and no second chance.
        const response = await withModelFallback(candidate => {
          attemptedModel = candidate;
          return ai.models.generateContent({ model: candidate, ...generationConfig });
        });
        const raw = response.text?.trim();
        if (!raw) { res.json({ days: [], warnings: ["AI 沒有回傳可檢視的行程提案。"] }); return; }
        let data;
        try {
          data = JSON.parse(raw.replace(/```json|```/g, "").trim());
        } catch {
          res.status(502).json({ error: "AI 回傳的行程格式無法解析，請重新產生。", provider: "google", model: attemptedModel });
          return;
        }
        /*
          The same two guards the activity planner has had all along.

          Price scrubbing and booking-ahead reminders lived only on
          `/api/activity-plans`, so one half of this product refused to quote a
          price it had not verified while the other half wrote 「門票約 2000 日
          圓」 into a note, and only one of them told anybody that teamLab sells
          out. Two standards inside one app, and the weaker one is the path a
          trip is actually created through.

          Reused rather than reimplemented: `stripPriceClaims` and
          `withRequiredPreparation` are the same functions, so the two paths
          cannot drift into disagreeing about what needs confirming.
        */
        const proposedDays = (Array.isArray(data.days) ? data.days : []).map((day: Record<string, unknown>) => ({
          ...day,
          items: (Array.isArray(day.items) ? day.items : []).map((item: Record<string, unknown>) => ({
            ...item,
            note: stripPriceClaims(typeof item.note === "string" ? item.note : undefined),
          })),
        }));
        const scheduleItems = proposedDays.flatMap((day: Record<string, unknown>) =>
          (Array.isArray(day.items) ? day.items : []).map((item: Record<string, unknown>) => ({
            title: typeof item.placeName === "string" ? item.placeName : "",
            placeName: typeof item.placeName === "string" ? item.placeName : "",
            notes: typeof item.note === "string" ? item.note : "",
          })));
        const preparation = markDepartureTiming(withRequiredPreparation(scheduleItems, []));

        res.json({
          days: proposedDays,
          warnings: (Array.isArray(data.warnings) ? data.warnings : [])
            .map((warning: unknown) => stripPriceClaims(typeof warning === "string" ? warning : undefined))
            .filter((warning: string | undefined): warning is string => Boolean(warning)),
          preparation,
        });
      } catch (error) {
        const quotaStatus = quotaStatusOf(error);
        if (quotaStatus) {
          // Report the quota failure exactly; never fabricate a local itinerary.
          console.error("Itinerary proposal quota/rate limit hit:", error);
          res.status(quotaStatus).json({ error: "AI 行程提案已達用量上限（HTTP 429），請稍後再試。你的選擇已保留。", provider: "google", model: attemptedModel, status: quotaStatus });
          return;
        }
        console.error("Itinerary proposal request failed:", error);
        res.status(502).json({ error: "AI 行程提案服務暫時無法使用。", provider: "google", model: attemptedModel });
      }
      return;
    }

    try {
      const ai = new GoogleGenAI({ apiKey });
      const prompt = `Create a realistic itinerary proposal only; never claim bookings. Dates ${input.startDate} to ${input.endDate}. Destination: ${input.destination || ''}. Existing itinerary (preserve it): ${JSON.stringify(input.existingItinerary || [])}. Saved travel inspiration with original context: ${JSON.stringify(input.savedInspirations || [])}. Flight anchors: ${JSON.stringify(input.flightAnchors || [])}. Constraints: ${input.constraints || ''}. Return JSON with days [{date,items:[{id,time,title,location,notes,type,date}]}], conflicts [{type,message,existingItemId,proposedItemId}], warnings []. Use only provided facts; unresolved places may remain text.`;
      // The chain, rather than a pair. A catch that only rethrows is two
      // models pretending to be a strategy.
      const response = await withModelFallback(model =>
        ai.models.generateContent({ model, contents: prompt, config: { responseMimeType: "application/json" } }));
      const raw = response.text?.trim();
      if (!raw) { res.json({ days: [], conflicts: [], warnings: ["AI 沒有回傳可檢視的行程提案。"] }); return; }
      const data = JSON.parse(raw.replace(/```json|```/g, '').trim());
      res.json({ days: Array.isArray(data.days) ? data.days : [], conflicts: Array.isArray(data.conflicts) ? data.conflicts : [], warnings: Array.isArray(data.warnings) ? data.warnings : [] });
    } catch { res.status(502).json({ error: "Itinerary planning service unavailable." }); }
  });

  /*
    One forecast per place per hour, shared by everybody.

    Measured on production: `forecast 429 from api.open-meteo.com: "Daily API
    request limit exceeded"`. The limit is counted against THIS SERVER's
    address, not per traveller — so a cache in the browser would protect one
    phone and leave the quota exactly where it was. It has to live here.

    An hour, because that is the resolution of the answer: Open-Meteo returns
    an hourly model, so a second request inside the same hour spends quota to
    receive the same numbers. Keyed to two decimals (~1km) for the same reason
    — two stops on one street are one forecast.

    Deliberately not a stale-on-failure fallback. Serving yesterday's forecast
    during an outage would make 「目前無法取得天氣」 disappear while the data
    behind it was wrong, and a wrong forecast is read as a right one.
  */
  const WEATHER_TTL_MS = 60 * 60 * 1000;
  const weatherCache = new Map<string, { at: number; body: unknown }>();

  app.get("/api/weather", async (req, res) => {
    const destination = typeof req.query.destination === "string" ? req.query.destination.trim() : "";
    const country = typeof req.query.country === "string" ? req.query.country.trim() : "";
    const latitude = Number(req.query.latitude); const longitude = Number(req.query.longitude);
    const hasCoordinates = Number.isFinite(latitude) && latitude >= -90 && latitude <= 90 && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180;
    if ((!destination && !hasCoordinates) || destination.length > 120) {
      res.status(400).json({ error: "A valid destination is required." });
      return;
    }

    try {
      let weatherLatitude = latitude; let weatherLongitude = longitude;
      if (!hasCoordinates) {
        const geocodeUrl = new URL("https://geocoding-api.open-meteo.com/v1/search"); geocodeUrl.searchParams.set("name", destination); geocodeUrl.searchParams.set("count", "1"); geocodeUrl.searchParams.set("language", "en"); geocodeUrl.searchParams.set("format", "json");
        const geocodeResponse = await fetch(geocodeUrl, { signal: AbortSignal.timeout(5_000) }); if (!geocodeResponse.ok) throw new Error(`geocode ${geocodeResponse.status} from ${geocodeUrl.host}`);
        const geocode = await geocodeResponse.json() as { results?: Array<{ latitude: number; longitude: number }> }; let place = geocode.results?.[0];
        if (!place && country && /korea|韓國|韩国/i.test(country)) { const fallback = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=kr&q=${encodeURIComponent(destination)}`, { headers: { 'User-Agent': 'Trippie/1.0' }, signal: AbortSignal.timeout(5_000) }); const results = await fallback.json() as Array<{ lat?: string; lon?: string }>; const match = results[0]; if (match && Number.isFinite(Number(match.lat)) && Number.isFinite(Number(match.lon))) place = { latitude: Number(match.lat), longitude: Number(match.lon) }; }
        if (!place) { res.status(404).json({ error: "Destination could not be resolved." }); return; }
        weatherLatitude = place.latitude; weatherLongitude = place.longitude;
      }

      const cacheKey = `${weatherLatitude.toFixed(2)},${weatherLongitude.toFixed(2)}`;
      const cached = weatherCache.get(cacheKey);
      if (cached && Date.now() - cached.at < WEATHER_TTL_MS) {
        res.json(cached.body);
        return;
      }

      const weatherUrl = new URL("https://api.open-meteo.com/v1/forecast");
      weatherUrl.searchParams.set("latitude", String(weatherLatitude));
      weatherUrl.searchParams.set("longitude", String(weatherLongitude));
      weatherUrl.searchParams.set("current", "temperature_2m,weather_code");
      weatherUrl.searchParams.set("daily", "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code");
      /*
        Two days, for 「少一個明天衣著建議」.

        What to wear is a question about tomorrow morning, asked tonight —
        today's numbers cannot answer it, and the second day costs the same
        request.
      */
      weatherUrl.searchParams.set("forecast_days", "2");
      weatherUrl.searchParams.set("timezone", "auto");
      const weatherResponse = await fetch(weatherUrl, { signal: AbortSignal.timeout(5_000) });
      /*
        Say which upstream refused, and with what.

        「另外為何沒有天氣資訊」 — the card read 「目前無法取得天氣」 for every
        destination, and the handler below answered that for every cause: DNS,
        timeout, 429, 500. The one fact that names the cause was destroyed by
        the error path, so nobody could tell a rate limit from an outage. The
        body text is included because a 429 and a 403 from the same host mean
        different repairs, and neither is guessable from 502.
      */
      if (!weatherResponse.ok) {
        const detail = await weatherResponse.text().catch(() => "");
        throw new Error(
          `forecast ${weatherResponse.status} from ${weatherUrl.host}: ${detail.slice(0, 200)}`,
        );
      }
      const weather = await weatherResponse.json() as {
        current?: { temperature_2m?: number; weather_code?: number };
        daily?: { temperature_2m_max?: number[]; temperature_2m_min?: number[]; precipitation_probability_max?: number[]; weather_code?: number[] };
      };
      const current = weather.current;
      const daily = weather.daily;
      if (typeof current?.temperature_2m !== "number" || typeof current.weather_code !== "number" || typeof daily?.temperature_2m_max?.[0] !== "number" || typeof daily.temperature_2m_min?.[0] !== "number" || typeof daily.precipitation_probability_max?.[0] !== "number") {
        throw new Error("Incomplete weather response");
      }
      const describe = (code: number) => code === 0 ? "晴朗" : code <= 3 ? "多雲" : code <= 48 ? "有霧" : code <= 67 ? "有雨" : code <= 77 ? "有雪" : code <= 82 ? "陣雨" : "雷雨";
      const condition = describe(current.weather_code);
      /*
        Tomorrow, when the provider gave a second day. Omitted rather than
        guessed from today: a forecast nobody returned is not a forecast, and
        a clothing line built on today's numbers would be confidently wrong
        on the morning it is read.
      */
      const tomorrow = typeof daily.temperature_2m_max?.[1] === "number"
        && typeof daily.temperature_2m_min?.[1] === "number"
        && typeof daily.precipitation_probability_max?.[1] === "number"
        ? {
            high: daily.temperature_2m_max[1],
            low: daily.temperature_2m_min[1],
            precipitationProbability: daily.precipitation_probability_max[1],
            condition: typeof daily.weather_code?.[1] === "number" ? describe(daily.weather_code[1]) : "",
          }
        : undefined;
      const body = { temperature: current.temperature_2m, condition, high: daily.temperature_2m_max[0], low: daily.temperature_2m_min[0], precipitationProbability: daily.precipitation_probability_max[0], ...(tomorrow ? { tomorrow } : {}) };
      weatherCache.set(cacheKey, { at: Date.now(), body });
      res.json(body);
    } catch (error) {
      /*
        Reported, not swallowed. `upstream` is diagnostic only — the traveller
        still reads 「目前無法取得天氣」, which is the honest thing to show
        somebody who cannot act on a status code. Nothing here retries or
        falls back: every repair past this point depends on knowing whether
        this is 429, DNS or a timeout, and guessing one produced a wrong fix
        earlier the same night.
      */
      const upstream = error instanceof Error ? error.message : String(error);
      console.error("Weather request failed:", upstream);
      res.status(502).json({ error: "Weather provider is unavailable.", upstream });
    }
  });

  io.on("connection", (socket) => {
    console.log("User connected:", socket.id);

    socket.on("join-trip", (tripId) => {
      socket.join(tripId);
      console.log(`Socket ${socket.id} joined trip ${tripId}`);

      // Send initial state if exists
      if (sharedTrips[tripId]) {
        socket.emit("trip-update", { tripId, state: sharedTrips[tripId] });
      }
    });

    socket.on("update-trip", (data) => {
      const { tripId, state } = data;
      sharedTrips[tripId] = state;
      // Broadcast to others in the room
      socket.to(tripId).emit("trip-update", { tripId, state });
    });

    socket.on("disconnect", () => {
      console.log("User disconnected:", socket.id);
    });
  });

  app.get("/api/destination-image", async (req, res) => {
    const apiKey = process.env.PEXELS_API_KEY;
    if (!apiKey) {
      res.status(503).json({ error: "Destination image provider is not configured." });
      return;
    }

    const rawQuery = typeof req.query.query === "string" ? req.query.query.trim() : "";
    if (!rawQuery || rawQuery.length > 120) {
      res.status(400).json({ error: "A valid destination query is required." });
      return;
    }

    const searchUrl = new URL("https://api.pexels.com/v1/search");
    searchUrl.searchParams.set("query", rawQuery);
    searchUrl.searchParams.set("orientation", "landscape");
    searchUrl.searchParams.set("size", "large");
    searchUrl.searchParams.set("per_page", "12");

    try {
      const response = await fetch(searchUrl, {
        headers: { Authorization: apiKey },
        signal: AbortSignal.timeout(5_000),
      });
      if (!response.ok) {
        res.status(response.status === 429 ? 429 : 502).json({
          error: "Destination image provider request failed.",
        });
        return;
      }

      const payload = (await response.json()) as {
        photos?: Array<{
          id: number;
          width: number;
          height: number;
          url: string;
          photographer: string;
          photographer_url: string;
          alt?: string;
          src?: { landscape?: string; large2x?: string; large?: string };
        }>;
      };
      const personTerms = /\b(person|people|man|woman|boy|girl|couple|portrait|selfie|crowd)\b/i;
      const photo = payload.photos?.find(
        (candidate) =>
          candidate.width >= 1200 &&
          candidate.width > candidate.height &&
          Boolean(candidate.src?.landscape || candidate.src?.large2x || candidate.src?.large) &&
          !personTerms.test(candidate.alt || ""),
      );

      if (!photo) {
        res.status(404).json({ error: "No suitable destination image was found." });
        return;
      }

      res.json({
        provider: "Pexels",
        providerPhotoId: String(photo.id),
        imageUrl: photo.src?.landscape || photo.src?.large2x || photo.src?.large,
        sourceUrl: photo.url,
        photographer: photo.photographer,
        photographerUrl: photo.photographer_url,
        licenseName: "Pexels License",
        licenseUrl: "https://www.pexels.com/license/",
        attributionRequired: true,
        destinationQuery: rawQuery,
      });
    } catch {
      res.status(502).json({ error: "Destination image provider is unavailable." });
    }
  });

  /**
   * What this instance has bought from Google, since it woke up.
   *
   * Answerable in one request because every cost conversation so far has been
   * a unit price multiplied by a number I made up — 「20 searches per traveller
   * per month」 was never measured, and the gap between $3,000 and $12,000 at
   * 10,000 testers is entirely that guess.
   *
   * Three honesty constraints are built into the answer rather than left to
   * whoever quotes it:
   *
   *  - `countingSince`, because Render's free instance sleeps. A snapshot is
   *    one process's waking life, never a month.
   *  - `marginalUsdIgnoringFreeQuota`, named so it cannot be read as a bill.
   *    Free quotas are monthly and account-wide; this process cannot know what
   *    another instance already spent.
   *  - counts per SKU rather than one total, because the whole finding in
   *    CLB-183 was that identical-looking calls sit in different tiers.
   *
   * Read-only, and it buys nothing itself.
   */
  app.get("/api/usage/google", (_req, res) => {
    res.json(googleUsageSnapshot());
  });

  /**
   * Which commit is live, answerable without a browser.
   *
   * Pairs with the 版本 line on the sync panel: when a traveller reports a
   * build, it can be checked against the deploy instead of against a guess at
   * which piece of UI copy a commit was supposed to add.
   */
  app.get("/api/version", (_req, res) => {
    /*
      The id of the build actually being served.

      「我為什麼打開還是依樣」 — this reported 「dev」 locally, and the staleness
      check treats 「dev」 on either side as 「cannot tell」 and stays silent. The
      one thing built to answer 「is this phone running the new code」 therefore
      never answered. The build writes its id into dist; this reads it back, so
      the two sides are comparing the same thing.
    */
    const deployedId = (() => {
      if (process.env.RENDER_GIT_COMMIT) return process.env.RENDER_GIT_COMMIT.slice(0, 7);
      try {
        const raw = readFileSync(path.join(__dirname, "dist", "version.json"), "utf8");
        const parsed = JSON.parse(raw) as { commit?: unknown };
        if (typeof parsed.commit === "string" && parsed.commit) return parsed.commit;
      } catch {
        // No build on disk yet: dev mode, where 「dev」 is the honest answer.
      }
      return "dev";
    })();
    res.json({
      commit: deployedId,
      startedAt: new Date(Date.now() - Math.round(process.uptime() * 1000)).toISOString(),
    });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    /*
      The page itself is never cached; the files it names always are.

      「我為什麼打開還是依樣」 — asset filenames carry a content hash, so a new
      build cannot be mistaken for an old one. That only helps if the HTML
      naming them is re-fetched: a phone holding yesterday's index.html asks for
      yesterday's bundle by name and gets it, forever, and the app looks
      unchanged however many times it is rebuilt.
    */
    app.use((req, res, next) => {
      if (req.path === "/" || req.path.endsWith(".html")) {
        res.setHeader("Cache-Control", "no-store, must-revalidate");
      }
      if (process.env.TRIPPIE_LOG_REQUESTS === "1") {
        console.log(`[req] ${new Date().toISOString()} ${req.method} ${req.path}`);
      }
      next();
    });
    app.use(express.static(path.join(__dirname, "dist")));
    // The single-page fallback, as a final middleware rather than app.get("*").
    // Express 5 rejects a bare "*" outright — the process exited on boot, so
    // this branch had never actually run.
    //
    // API paths are excluded on purpose: answering an unknown /api/ route with
    // index.html turns a 404 into a JSON parse error at the other end, which
    // is a much harder thing to read from a phone in another country.
    app.use((req, res, next) => {
      if (req.method !== "GET" || req.path.startsWith("/api/")) { next(); return; }
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();

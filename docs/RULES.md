# Seep — Authoritative Rules Spec (for the engine)

This is the source of truth for `shared/src/engine`. Terms in **bold** should map to names in code.
Anything marked **[config]** must be a field in `RuleConfig` with the stated default.

---

## 1. Cards

- One standard 52-card deck, no jokers. Suits: ♠ ♥ ♦ ♣.
- **Capture value** (`value`): A=1, 2–10 = face value, J=11, Q=12, K=13.
- Card id format: `"<rank><suit>"`, e.g. `"KS"`, `"10D"`, `"AH"`.

## 2. Table modes

| Mode | Players | Teams | Cards per player (total) |
|---|---|---|---|
| `FOUR` | 4 | 2 fixed teams; seats 0 & 2 vs 1 & 3 (partners opposite) | 12 |
| `THREE` | 3 | none (everyone solo) | 4 at a time from a draw pile (§3.8) |
| `TWO` | 2 | none (solo) | 4 at a time from a draw pile (§3.8) |

- Seating and play order go **counterclockwise**. In code, "next player" = `(seat + 1) % n`, and the UI places seats counterclockwise.
- "Side" means a team in `FOUR` and a single player in `TWO` and `THREE`. Scoring and captures belong to the **side**.

## 3. Deal and bid

1. The dealer is chosen randomly for the first deal of a match.
2. The **bidder** is the player who plays right after the dealer (`next(dealer)`).
3. The dealer gives the bidder **4 cards** and places **4 cards face down on the floor**.
4. **Bid:** the bidder must declare a value **9–13** for which they hold a card of that value in those 4 cards.
5. If the bidder holds no card of value ≥ 9, the hand is shown, the deal is **void**, and the same dealer reshuffles and redeals. This repeats until a bid is possible. **[config] `maxRedeals` default unlimited.**
6. The 4 floor cards are turned face up. The bidder's **opening move must use the bid value**, choosing one of:
   - **BUILD** a house of exactly the bid value (hand card + floor cards), or
   - **CAPTURE** using a hand card whose value equals the bid, or
   - **THROW** a hand card of the bid value as a loose card. This is allowed only if neither BUILD nor CAPTURE at the bid value is possible.
7. The rest of the deck is then dealt in packets of 4 counterclockwise until each player has their full hand:
   - `FOUR`: everyone ends with 12 cards (the bidder has 11 left after the opening move).
   - `THREE`: everyone ends with 16 (bidder 15 left). **[house rule — see §11]**
   - `TWO`: each player ends with 12, and the remaining 24 cards form **two face-down reserve hands of 12** (see §10).
8. After the opening move, normal play continues with `next(bidder)`. In `FOUR` this is the dealer's partner, which matches the traditional rule. Each player then plays in counterclockwise order until all hands are empty.

### 3.8 Draw pile (`TWO` and `THREE`)

**[config] `dealStyle` default `'DRAW'` for TWO and THREE, `'PACKETS'` for FOUR (fixed, not a room option).** Steps 1–6
are unchanged. Instead of step 7:

- After the opening move the bidder draws back up to 4, then every other player is dealt 4 (counterclockwise from
  the bidder). The rest of the deck stays face down as the **draw pile**.
- After **every** play (throw, capture, build, raise or cement), the player draws 1 card from the draw pile, so hands
  stay at 4 until it runs out. Then the remaining cards are played out.
- There are no reserve hands and no second half in TWO (§10's halves apply only to `'PACKETS'`).
- The deal ends when the draw pile and every hand are empty.

## 4. Turn actions

On each turn the player plays **exactly one card from hand** as one of these move types:

```ts
type Move =
  | { type: 'THROW';   cardId }                                   // leaves the card loose on the floor
  | { type: 'CAPTURE'; cardId; targets: CaptureTarget[] }         // takes loose sets and/or a house
  | { type: 'BUILD';   cardId; looseCardIds: string[]; value }    // create a new ordinary house
  | { type: 'BREAK';   cardId; houseId; newValue; looseCardIds?: string[] } // raise someone else's ordinary house
  | { type: 'CEMENT';  cardId; houseId; looseCardIds?: string[] } // make a house pakka / add to a pakka house
type CaptureTarget = { kind: 'LOOSE_SET'; cardIds: string[] } | { kind: 'HOUSE'; houseId: string };
```

There is also `{ type: 'BID'; value }`, used only during the bid phase.

## 5. Houses

- A **house** is a pile of ≥2 floor cards with a **value** in 9..13. It can only be captured as a whole.
- Each house has **owners** (a set of player ids) and a flag **`cemented`** (pakka).
- **Ownership invariant:** every owner must hold at least one card of the house's value until the house is captured or (for an ordinary house) broken by someone else. Any move that would break this invariant is **illegal**. If a player owns several houses, or co-owns one, they need enough matching cards to cover each obligation, one card per distinct house value. Two houses of the same value can't exist (see below), so this means one card per owned house value.
- **Only one house per value on the floor.** If a move would create a second house of a value that already exists, the two piles **merge into one cemented house** (the owners combine).
- **A loose card and a house of the same value can't coexist.** When a house of value V is created, broken into V or cemented, every **single loose card of value V** is automatically pulled into it, and the house becomes cemented.
- Loose **sets** that sum to V can also be added. **[config] `absorbLooseSums` default `'PLAYER_CHOICE'`:** the player may add any non-overlapping loose sets summing to V. The alternative `'MAXIMAL'` forces a maximal non-overlapping collection, like capture.
- You may only build or raise houses **for yourself**. You can never act on your partner's behalf.
- **At most 2 houses on the floor.** **[config] `maxHouses` default 2 (fixed, not a room option).** While 2 houses are down, a BUILD that would create a new house is illegal (`HOUSE_LIMIT`). Adding to, raising, cementing or capturing the existing houses (and building into one of the same value) is still allowed; other cards are played loose.

### 5.1 BUILD (new ordinary house)
- Hand card `c` + chosen loose cards `L` (≥1 card) with `value(c) + Σvalue(L) = V`, where `V ∈ 9..13`.
- The player must **still hold** another card of value `V` after playing `c`.
- If a house of value `V` already exists → this becomes a merge and the result is a **cemented** house (see §5).
- If the player plays a card of value `V` itself onto loose cards summing to `V` (they hold two V cards) → the result is a **cemented** house straight away.
- If loose cards of value/sum V remain after building → they are absorbed and the house becomes **cemented**.

### 5.2 BREAK (raise someone else's ordinary house)
- Target: an **ordinary** (not cemented) house whose owners do **not** include the mover.
- Add hand card `c` (plus optionally loose cards) so the new total `V' = V + value(c) + Σloose` is in 9..13, with `V' > V`.
- Only a **hand card** can start a break. Loose cards alone can never break a house.
- The mover must still hold a card of value `V'` after playing `c`.
- After the break, the house's owners become **{mover}** only, and the previous owners are released from that obligation.
- If a house or loose cards of value `V'` already exist → merge → **cemented**.
- **You can never break your own house.** Cemented houses can never be broken.

### 5.3 CEMENT (make pakka / add to pakka)
- Target: any house of value `V` (own, partner's or opponent's).
- Add either (a) a hand card of value `V`, or (b) a hand card + loose cards summing to `V`. Either way the added "copy" must equal `V`.
- Also absorb loose sets of value V per §5.
- If the target is **your own** house and you add a hand card of value `V`, you must still hold **another** V card afterwards.
- If the target is an **opponent's** house, you become a **co-owner** and must still hold a V card afterwards.
- If the target is your **partner's** house (`FOUR` only), you do **not** become an owner and need no V card afterwards.
- Result: `cemented = true`.
- Cementing by breaking (pagat's method 3) is covered by **BREAK** followed by the merge rule, since it produces a merged cemented house. It doesn't need its own move type.

## 6. Capture

- With hand card `c` of value `v`, the player takes:
  - any **loose sets** whose values sum to `v` (a single loose card of value v is a set of size 1), and/or
  - **the house** of value `v` if one exists. A house can only be taken by a single card of exactly its value and can never be part of a summed set.
- Sets must not overlap.
- **Compulsory maximal capture:** the chosen collection must be *maximal*. After removing it, no further loose set summing to `v` may remain, and if a house of value `v` exists it **must** be taken. If several maximal collections exist, the player chooses.
- **A THROW is illegal if card `c` could capture anything.** In that case the move must be a CAPTURE (or a BUILD/BREAK/CEMENT if one is legal for that card). Example: with a 3 and a 5 loose, a 3, a 5 or an 8 (3 + 5) cannot be thrown.
- **Forced seep for house owners.** **[config] `ownerMustSeep` default true (fixed, not a room option).** If the mover owns the only house on the floor, holds its value, and a capture with that value would clear the whole floor (the house plus all loose cards), that seep is the only legal move (`MUST_SEEP`). Players who are not owners of the house (including a partner who never contributed to it) may choose. If two players co-own the house, whoever gets the turn first must sweep. Example: you own a house of 13 with a 5 loose; the previous player throws an 8; you must sweep with your King.
- Captured cards plus `c` go to the mover's side pile. Record the capturing side as **`lastCapturer`**.
- **Seep (sweep):** if the floor (loose cards + houses) is empty after a capture, it's a seep:
  - Opening move of the deal (bidder's first play): **25** points. **[config] `seepFirstPlay` default 25**
  - The last card of the deal (the final play of the whole deal): **0**. **[config] `seepLastPlay` default 0**
  - Otherwise: **50**. **[config] `seepValue` default 50**
  - Store seeps as events so the UI can celebrate and the score sheet can show a count.
- **Seep takes the pile (`TWO` and `THREE`).** **[config] `seepTakesPile` default true for TWO and THREE, false for FOUR (fixed, not a room option).** A seep scores **no points** (first, normal or last play, in either variant). Instead the sweeper takes the **whole captured pile of the player who played just before them** (`PILE_TAKEN` event). In THREE the third player's pile is untouched. If that player has no pile yet, nothing extra happens.

## 7. THROW

- Puts the card on the floor as a loose card. Illegal if the card could capture (see §6).
- Illegal if it would break the ownership invariant (for example throwing your last card matching a house you own).
- **A card that can join your own house can't be thrown loose.** **[config] `throwMustJoinOwnHouse` default true (fixed, not a room option).** If the mover owns a house of value V and card `c` plus loose cards can make V (a legal CEMENT onto that house), throwing `c` is illegal (`MUST_JOIN_HOUSE`). The player may add it to the house, use it to BUILD another house, capture with it, or play a different card. Example: you own a 12-house with J and 4 loose. An A (A + J) or an 8 (8 + 4) can't be thrown, but an A can still build a 10 with a loose 9.
- If the thrown card's value equals an existing house value, it captures that house instead. That's handled because THROW is illegal whenever a capture is possible.

## 8. End of deal

- The deal ends when every player has played all their cards (in `TWO`, after both halves).
- All houses must already be captured. This should follow automatically from the ownership invariant, so `assert` it.
- Any remaining loose cards go to **`lastCapturer`**. If nobody captured at all, they go to the dealer's side.

## 9. Scoring

### 9.1 100-point variant (default) — `variant: 'HUNDRED'`
- Spades: points = capture value (A♠=1 … K♠=13), 91 in total.
- A♥, A♦, A♣: 1 each (3).
- 10♦: 6 points. (The 10♦ is not a spade, so it only counts once.)
- Total = **100** per deal (before seeps).
- Deal score per side = card points + seep bonuses.

**FOUR (teams), match = "baazi":**
- If both teams score ≥ **20** card+seep points in the deal, add the difference to a running **lead** for the higher team. Track a single signed number.
- **Minimum rule:** a team scoring < 20 in a deal **loses the baazi immediately**. **[config] `minimumRule` default ON in every mode, `minimumPoints` default 20** (owner's rule, was 9).
- A team wins a baazi when its lead reaches **≥ 100**. **[config] `baaziTarget` default 100.** The lead then resets to 0.
- A match = N baazis, agreed by the host. **[config] `baazisToWin` default 1.**

**TWO:** the same difference-based lead as FOUR. `minimumRule` default ON.

**THREE (house rule):** each player has a cumulative score. Add each player's deal points to their total. The first player to reach `targetScore` (**[config] default 100**, owner's rule, was 200) at the end of a deal wins, and ties continue another deal. `minimumRule` default **ON** in THREE: a player under 20 in a deal adds nothing for that deal.

### 9.2 Dealer rotation (FOUR and TWO)
- If the dealer's side is behind or level after the deal, the **same dealer deals again**.
- If the dealer's side is ahead, the deal passes to `next(dealer)`, who is on the trailing side.
- After a baazi ends, the deal passes to the **partner of** the player who would otherwise have dealt (FOUR). In TWO it just passes to `next`.
- **THREE:** simple rotation, `dealer = next(dealer)` every deal. **[house rule]**

### 9.3 30-point Punjab variant — `variant: 'THIRTY'` (optional, Phase 6)
- Points: 10♦=12, 9♠=9, 2♠=1, each ace=1, and 4 points to the side capturing **more cards** (split 2/2 on a tie, **[config]**). Total 30.
- After the bidder's 4 and the 4 floor cards are dealt, if 10♦ or 9♠ is among the 4 floor cards → full redeal.
- A seep scores the capture value of the card that made it, including on the first play.
- No minimum rule. The match is won at a 30-point lead **[config]**.
- **Satthi:** a side taking all 30 card points in one deal scores 60.

## 10. TWO-player specifics

> These halves and reserve hands apply only to `dealStyle: 'PACKETS'` (configs stored before R-020). New TWO games use the draw pile (§3.8).

- Deal: the non-dealer is the bidder. They get 4 cards and 4 go on the floor, then the opening move is made. After that each player is dealt up to 12 cards in packets, and the remaining 24 cards become two face-down **reserve hands** of 12.
- **First half:** both players play out their 12 cards. Houses must all be captured by the end of the first half. The engine must forbid any move that would leave a house that can't be captured before the half ends. This is handled by the ownership invariant, because the owner still holds the card. **Assert at the half boundary.**
- **Half boundary:** loose cards **stay** on the floor, and each player picks up one reserve hand (the bidder's side takes the first one).
- **[config] `rebidSecondHalf` default false.** If true, the first player of the second half must open with a bid exactly like §3.6.
- Seep on the very last play of the second half = `seepLastPlay` (0). A seep on the last play of the first half is a normal 50. **[config]**

## 11. THREE-player specifics (house rules — make all configurable)

- 4 cards to the bidder, 4 to the floor, then hands of 4 from the draw pile (§3.8). (With `dealStyle: 'PACKETS'`: the rest is dealt so everyone holds 16.)
- Everyone plays solo. You can break or cement anyone's house, and there's no partner exception in CEMENT.
- Scoring as in §9.1 THREE.

## 12. Engine API (required)

```ts
createMatch(config: MatchConfig, players: PlayerId[], seed: string): MatchState
startDeal(state): MatchState                       // shuffle, deal 4+4, enter BIDDING
getLegalMoves(state, playerId): Move[]             // includes BID options in bidding phase
validateMove(state, playerId, move): { ok: true } | { ok: false; code: RuleErrorCode; message: string }
applyMove(state, playerId, move): { state: MatchState; events: GameEvent[] }   // throws on illegal
redactFor(state, playerId | 'SPECTATOR'): PublicMatchView
scoreDeal(state): DealScore
replay(config, players, seed, moves): MatchState
```

- `GameEvent` examples: `DEALT`, `BID_MADE`, `REDEAL`, `CARD_THROWN`, `HOUSE_BUILT`, `HOUSE_BROKEN`, `HOUSE_CEMENTED`, `HOUSES_MERGED`, `CAPTURED`, `SEEP`, `HALF_ENDED`, `RESERVE_PICKED`, `DEAL_ENDED`, `BAAZI_WON`, `MATCH_ENDED`. The UI drives animations from these events.
- `RuleErrorCode` examples: `NOT_YOUR_TURN`, `CARD_NOT_IN_HAND`, `BID_OUT_OF_RANGE`, `BID_CARD_NOT_HELD`, `OPENING_MUST_USE_BID`, `MUST_CAPTURE`, `CAPTURE_NOT_MAXIMAL`, `HOUSE_VALUE_OUT_OF_RANGE`, `MUST_HOLD_HOUSE_CARD`, `CANNOT_BREAK_OWN_HOUSE`, `CANNOT_BREAK_CEMENTED`, `BREAK_NEEDS_HAND_CARD`, `SUM_MISMATCH`, `OVERLAPPING_SETS`, `HOUSE_LIMIT`, `MUST_SEEP`, `MUST_JOIN_HOUSE`.

## 13. Test scenarios that must exist (minimum)

1. Bid redeal when the bidder has no 9+.
2. Opening move forced to use the bid value. THROW at the bid value is only allowed when nothing else is.
3. Capture: a jack with floor 2,3,5,6 → the options are {2,3,6} or {5,6}, never both, and the result must be maximal.
4. THROW rejected when a capture is possible.
5. Build 5+4 → 9-house, rejected if the builder doesn't hold another 9.
6. Break: an opponent's 9-house + hand A → 10-house, and the breaker must hold a 10. Breaking your own house is rejected. Breaking a cemented house is rejected.
7. Building a second house of an existing value → merged, cemented.
8. A loose card of value V is absorbed when a V-house is created.
9. Cementing an opponent's house → co-owner obligation enforced.
10. Cementing a partner's house in FOUR → no obligation.
11. Ownership invariant: can't throw your last matching card while owning that house.
12. Seep values: first play 25, last play 0, otherwise 50.
13. Leftover loose cards go to lastCapturer.
14. Scoring sums to 100 (+ seeps) for random full deals (property test).
15. A third house can't be built while 2 are down; adding to the existing houses still works.
16. A house owner who can clear the floor with their house must seep; a non-owner may choose.
17. TWO/THREE draw pile: hands of 4, one draw after every play, never more than 4 in hand, no half break.
18. TWO/THREE seep: no points; the previous player's pile moves to the sweeper (only theirs in THREE). FOUR unchanged.
19. Minimum 20 loses the baazi (FOUR/TWO) or scores nothing for the deal (THREE); THREE is won at 100.
20. A card that can join the mover's own house can't be thrown; adding it, building another house or capturing still works; non-owners are not restricted.
15. 9-point rule ends the baazi. A 100 lead wins the baazi. Dealer rotation per §9.2.
16. TWO: reserve hands, loose cards carry over, no house survives the half.
17. THREE: 16 cards each, solo ownership rules, target score.
18. Redaction: no player view contains another player's hand or the deck order.

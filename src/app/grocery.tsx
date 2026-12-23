import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { card, colors, Screen } from '../components/Screen';
import { AISLES, amountLabel, buildItems, EMPTY_LIST, listText, loadGrocery, saveGrocery, type GroceryItem, type GroceryList } from '../lib/grocery';
import { newId } from '../lib/reminders';
import { useApp } from '../lib/store';
import { themed } from '../lib/theme';

const AISLE_ICON: Record<string, string> = {
  Produce: '🥬',
  'Meat & fish': '🍗',
  'Dairy & eggs': '🥚',
  'Plant-based & fridge': '🌱',
  'Bread & grains': '🍞',
  'Cans & jars': '🥫',
  Frozen: '🧊',
  'Pantry & spices': '🧂',
  Other: '🛒',
};

export default function GroceryScreen() {
  const [list, setList] = useState<GroceryList | null>(null);
  const [extra, setExtra] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [showCart, setShowCart] = useState(false);
  const listRef = useRef<GroceryList | null>(null);
  listRef.current = list;

  useFocusEffect(
    useCallback(() => {
      loadGrocery().then(setList);
    }, []),
  );
  const { syncTick } = useApp();
  useEffect(() => {
    if (syncTick) loadGrocery().then(setList);
  }, [syncTick]);

  const back = () => (router.canGoBack() ? router.back() : router.navigate('/meal-prep'));

  const update = (fn: (l: GroceryList) => GroceryList) => {
    const next = fn(listRef.current ?? EMPTY_LIST);
    listRef.current = next;
    setList(next);
    saveGrocery(next);
    setConfirmClear(false);
    setNote(null);
  };

  if (!list) return <Screen title="Grocery list">{null}</Screen>;

  const items = buildItems(list);
  const checked = new Set(list.checked);
  const toBuy = items.filter((i) => !checked.has(i.key));
  const inCart = items.filter((i) => checked.has(i.key));
  const toggle = (key: string) =>
    update((l) => ({ ...l, checked: l.checked.includes(key) ? l.checked.filter((k) => k !== key) : [...l.checked, key] }));

  const setServings = (id: string, n: number) =>
    update((l) => (n < 1 ? { ...l, recipes: l.recipes.filter((r) => r.id !== id) } : { ...l, recipes: l.recipes.map((r) => (r.id === id ? { ...r, servings: n } : r)) }));

  const addExtra = () => {
    const name = extra.trim();
    if (!name) return;
    update((l) => ({ ...l, extras: [...l.extras, { id: newId(), name: name[0].toUpperCase() + name.slice(1), addedAt: Date.now() }] }));
    setExtra('');
  };

  const removeItem = (item: GroceryItem) => {
    if (!item.extra) return;
    const id = item.key.slice('extra:'.length);
    update((l) => ({ ...l, extras: l.extras.filter((x) => x.id !== id), checked: l.checked.filter((k) => k !== item.key) }));
  };

  const clearCart = () =>
    update((l) => {
      // Your own items that are ticked off go away; recipe items stay ticked until you start a new list.
      const gone = new Set(inCart.filter((i) => i.extra).map((i) => i.key));
      return { ...l, extras: l.extras.filter((x) => !gone.has(`extra:${x.id}`)), checked: l.checked.filter((k) => !gone.has(k)) };
    });

  const startOver = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    update(() => EMPTY_LIST);
  };

  const shareList = async () => {
    const text = listText(items, checked);
    try {
      if (Platform.OS === 'web') {
        await Clipboard.setStringAsync(text);
        setNote('Copied. Paste it into Notes or a message.');
      } else {
        await Share.share({ message: text });
      }
    } catch {
      await Clipboard.setStringAsync(text);
      setNote('Copied to your clipboard.');
    }
  };

  const empty = !list.recipes.length && !list.extras.length;
  const pantryOnly = (i: GroceryItem) => i.noAmount && !i.extra;

  return (
    <Screen title="Grocery list" subtitle={empty ? 'Built from your Meal Prep recipes' : `${toBuy.length} to buy${inCart.length ? ` · ${inCart.length} in the cart` : ''}`}>
      <Pressable onPress={back} style={styles.back} accessibilityRole="link" hitSlop={12}>
        <Text style={styles.backText}>‹ Back to Meal Prep</Text>
      </Pressable>

      {empty ? (
        <View style={card.box}>
          <Text style={styles.body}>
            Your list is empty. In Meal Prep, open a recipe and tap "Add to grocery list". Its ingredients show up here, added up and sorted by aisle. You can also type items in below.
          </Text>
          <Pressable onPress={() => router.navigate('/meal-prep')} style={[styles.darkButton, { marginTop: 12 }]} accessibilityRole="button">
            <Text style={styles.darkText}>Find recipes</Text>
          </Pressable>
        </View>
      ) : null}

      {list.recipes.length ? (
        <View style={card.box}>
          <Text style={card.heading}>Recipes you're making</Text>
          {list.recipes.map((r, i) => (
            <View key={r.id} style={[styles.recipeRow, i > 0 && styles.divider]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.recipeName} numberOfLines={2}>
                  {r.name}
                </Text>
                <Text style={styles.muted}>
                  {r.servings} serving{r.servings === 1 ? '' : 's'}, sized to your target
                </Text>
              </View>
              <View style={styles.stepper}>
                <Pressable onPress={() => setServings(r.id, r.servings - 1)} style={styles.stepBtn} hitSlop={6} accessibilityRole="button" accessibilityLabel={r.servings === 1 ? `Remove ${r.name}` : `One less serving of ${r.name}`}>
                  <Text style={styles.stepText}>{r.servings === 1 ? '✕' : '−'}</Text>
                </Pressable>
                <Text style={styles.stepCount}>{r.servings}</Text>
                <Pressable onPress={() => setServings(r.id, r.servings + 1)} style={styles.stepBtn} hitSlop={6} accessibilityRole="button" accessibilityLabel={`One more serving of ${r.name}`}>
                  <Text style={styles.stepText}>+</Text>
                </Pressable>
              </View>
            </View>
          ))}
          <Text style={[styles.muted, { marginTop: 10 }]}>Making a few days at once? Tap + and the amounts below go up.</Text>
        </View>
      ) : null}

      {/* Always there, so you can start a list by hand too. */}
      <View style={styles.addRow}>
        <TextInput
          value={extra}
          onChangeText={setExtra}
          onSubmitEditing={addExtra}
          placeholder="Add something else, like coffee"
          placeholderTextColor="#5B6680"
          style={styles.addInput}
          returnKeyType="done"
          accessibilityLabel="Add an item"
        />
        <Pressable onPress={addExtra} style={[styles.addBtn, !extra.trim() && { opacity: 0.5 }]} disabled={!extra.trim()} accessibilityRole="button">
          <Text style={styles.darkText}>Add</Text>
        </Pressable>
      </View>

      {AISLES.map((aisle) => {
        const xs = toBuy.filter((i) => i.aisle === aisle && !pantryOnly(i));
        if (!xs.length) return null;
        return (
          <View key={aisle} style={card.box}>
            <Text style={card.heading}>
              {AISLE_ICON[aisle]}  {aisle}
            </Text>
            {xs.map((item, i) => (
              <ItemRow key={item.key} item={item} first={i === 0} onToggle={() => toggle(item.key)} onRemove={item.extra ? () => removeItem(item) : undefined} showFrom={list.recipes.length > 1} />
            ))}
          </View>
        );
      })}

      {toBuy.some(pantryOnly) ? (
        <View style={card.box}>
          <Text style={card.heading}>🧂  Check you have these</Text>
          <Text style={[styles.muted, { marginBottom: 6 }]}>Seasonings and extras the recipes use a little of.</Text>
          {toBuy.filter(pantryOnly).map((item, i) => (
            <ItemRow key={item.key} item={item} first={i === 0} onToggle={() => toggle(item.key)} showFrom={false} />
          ))}
        </View>
      ) : null}

      {!empty && !toBuy.length ? (
        <View style={card.box}>
          <Text style={styles.body}>Everything's in the cart. 🎉</Text>
        </View>
      ) : null}

      {inCart.length ? (
        <View style={card.box}>
          <Pressable onPress={() => setShowCart(!showCart)} style={styles.cartHead} accessibilityRole="button">
            <Text style={[card.heading, { marginBottom: 0, flex: 1 }]}>✓  In the cart · {inCart.length}</Text>
            <Text style={styles.link}>{showCart ? 'Hide' : 'Show'}</Text>
          </Pressable>
          {showCart ? (
            <View style={{ marginTop: 8 }}>
              {inCart.map((item, i) => (
                <ItemRow key={item.key} item={item} first={i === 0} done onToggle={() => toggle(item.key)} showFrom={false} />
              ))}
              {inCart.some((i) => i.extra) ? (
                <Pressable onPress={clearCart} style={{ marginTop: 10 }} accessibilityRole="button">
                  <Text style={styles.link}>Remove the items you added yourself</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {!empty ? (
        <>
          <Pressable onPress={shareList} style={styles.darkButton} accessibilityRole="button">
            <Text style={styles.darkText}>{Platform.OS === 'web' ? 'Copy list' : 'Share list'}</Text>
          </Pressable>
          {note ? <Text style={[styles.muted, { textAlign: 'center', marginTop: 8 }]}>{note}</Text> : null}
          <Pressable onPress={startOver} style={styles.clearBtn} accessibilityRole="button">
            <Text style={[styles.clearText, confirmClear && { color: '#F87171' }]}>{confirmClear ? 'Tap again to clear the whole list' : 'Start a new list'}</Text>
          </Pressable>
        </>
      ) : null}
    </Screen>
  );
}

function ItemRow({ item, first, done, onToggle, onRemove, showFrom }: { item: GroceryItem; first: boolean; done?: boolean; onToggle: () => void; onRemove?: () => void; showFrom: boolean }) {
  const amount = amountLabel(item);
  return (
    <View style={[styles.itemRow, !first && styles.divider]}>
      <Pressable onPress={onToggle} style={styles.itemMain} accessibilityRole="checkbox" accessibilityState={{ checked: !!done }} accessibilityLabel={`${item.name}${amount ? `, ${amount}` : ''}`}>
        <View style={[styles.box, done && styles.boxOn]}>{done ? <Text style={styles.tick}>✓</Text> : null}</View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.itemName, done && styles.doneText]}>{item.name}</Text>
          {showFrom && item.from.length ? (
            <Text style={styles.from} numberOfLines={1}>
              {item.from.join(' · ')}
            </Text>
          ) : null}
        </View>
        {amount ? <Text style={[styles.amount, done && styles.doneText]}>{amount}</Text> : null}
      </Pressable>
      {onRemove ? (
        <Pressable onPress={onRemove} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${item.name}`} style={{ paddingLeft: 10 }}>
          <Text style={styles.remove}>✕</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  back: { marginBottom: 12, alignSelf: 'flex-start' },
  backText: { color: colors.link, fontWeight: '700', fontSize: 15 },
  body: { fontSize: 15, color: colors.ink, lineHeight: 21 },
  muted: { fontSize: 13, color: colors.muted, lineHeight: 18 },
  link: { color: colors.link, fontWeight: '700', fontSize: 14 },
  divider: { borderTopWidth: 1, borderTopColor: colors.line },
  recipeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  recipeName: { fontSize: 15, fontWeight: '700', color: colors.ink },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.field, borderRadius: 12, padding: 3 },
  stepBtn: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
  stepText: { fontSize: 18, fontWeight: '700', color: colors.ink },
  stepCount: { minWidth: 26, textAlign: 'center', fontSize: 16, fontWeight: '800', color: colors.ink },
  addRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  addInput: { flex: 1, minWidth: 0, backgroundColor: colors.field, borderRadius: 14, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14, paddingVertical: 13, fontSize: 16, color: colors.ink, outlineWidth: 0 },
  addBtn: { backgroundColor: colors.accent, borderRadius: 14, paddingHorizontal: 18, justifyContent: 'center' },
  itemRow: { flexDirection: 'row', alignItems: 'center' },
  itemMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  box: { width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: colors.check, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  tick: { color: '#fff', fontSize: 14, fontWeight: '800' },
  itemName: { fontSize: 16, color: colors.ink, fontWeight: '600' },
  from: { fontSize: 12, color: colors.muted, marginTop: 1 },
  amount: { fontSize: 15, color: colors.ink, fontWeight: '700' },
  doneText: { color: colors.muted, textDecorationLine: 'line-through' },
  remove: { fontSize: 15, color: colors.muted },
  cartHead: { flexDirection: 'row', alignItems: 'center' },
  darkButton: { backgroundColor: colors.accent, borderRadius: 14, paddingVertical: 15, alignItems: 'center' },
  darkText: { fontSize: 16, fontWeight: '700', color: '#fff' },
  clearBtn: { padding: 14, alignItems: 'center' },
  clearText: { fontSize: 15, color: colors.muted, fontWeight: '600' },
}));

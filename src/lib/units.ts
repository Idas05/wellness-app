import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

/**
 * Pounds and inches, or kilograms and centimeters. Everything is still saved in pounds and inches,
 * so switching never changes your data; only what's shown and typed is converted.
 */
export type Units = 'imperial' | 'metric';

const KEY = 'settings.units';
const KG_PER_LB = 0.45359237;
const CM_PER_IN = 2.54;

let units: Units = 'imperial';
const listeners = new Set<() => void>();

export async function loadUnits() {
  const saved = await AsyncStorage.getItem(KEY).catch(() => null);
  if (saved === 'metric' || saved === 'imperial') units = saved;
}

export function setUnits(next: Units) {
  if (next === units) return;
  units = next;
  AsyncStorage.setItem(KEY, next).catch(() => {});
  listeners.forEach((l) => l());
}

export function useUnits(): Units {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => units,
    () => units,
  );
}

export const isMetric = () => units === 'metric';
const round1 = (n: number) => Math.round(n * 10) / 10;

/** "lb" or "kg". */
export const wUnit = () => (isMetric() ? 'kg' : 'lb');
/** "in" or "cm". */
export const lenUnit = () => (isMetric() ? 'cm' : 'in');

/** Pounds as shown: in kg when metric, to one decimal. */
export const showW = (lb: number) => round1(isMetric() ? lb * KG_PER_LB : lb);
/** A typed weight back to pounds. */
export const toLb = (typed: number) => (isMetric() ? typed / KG_PER_LB : typed);
/** "180 lb" or "81.6 kg". */
export const fmtW = (lb: number) => `${showW(lb)} ${wUnit()}`;

/** Inches as shown: in cm when metric. */
export const showLen = (inches: number) => round1(isMetric() ? inches * CM_PER_IN : inches);
/** A typed length back to inches. */
export const toIn = (typed: number) => (isMetric() ? typed / CM_PER_IN : typed);

/** Workout set weights are saved as text in pounds. These convert that text for showing and typing. */
export function showWText(lbText: string): string {
  const n = parseFloat(lbText);
  return Number.isFinite(n) ? String(showW(n)) : lbText;
}
export function toLbText(typed: string): string {
  const n = parseFloat(typed);
  if (!isMetric() || !Number.isFinite(n)) return typed;
  return String(Math.round(toLb(n) * 100) / 100);
}

/** Height as "5 ft 10 in" or "178 cm". */
export function fmtHeight(inches: number) {
  if (isMetric()) return `${Math.round(inches * CM_PER_IN)} cm`;
  return `${Math.floor(inches / 12)} ft ${Math.round(inches % 12)} in`;
}

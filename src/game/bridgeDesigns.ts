// Bridge materials and construction styles by region.

import type { regions } from './generateRealm';
import type { BridgeStyle } from './types';

export interface BridgeDesign {
  style: BridgeStyle;
  camber: number;
  wear: number;
  deck: string;
  frame: string;
  trim: string;
}

export const builtStone: BridgeDesign = {
  style: 'stone',
  camber: 0.3,
  wear: 0.1,
  deck: '#aba99a',
  frame: '#aca590',
  trim: '#c8bda5',
};

export const regionalBridges = {
  'Alderwood Vale': {
    style: 'plank',
    camber: -0.19,
    wear: 0.7,
    deck: '#b79c79',
    frame: '#776551',
    trim: '#a79275',
  },
  'Mistfall Reach': {
    style: 'trestle',
    camber: -0.27,
    wear: 0.85,
    deck: '#978e75',
    frame: '#645e49',
    trim: '#87856e',
  },
  Frostmere: {
    style: 'trestle',
    camber: 0.16,
    wear: 0.3,
    deck: '#a5947c',
    frame: '#766758',
    trim: '#aa9a83',
  },
  'Amber Dunes': {
    style: 'stone',
    camber: 0.29,
    wear: 0.65,
    deck: '#cbaa7e',
    frame: '#b98f62',
    trim: '#d7b88a',
  },
  'Greyspire Pass': {
    style: 'stone',
    camber: 0.59,
    wear: 0.85,
    deck: '#9b9c93',
    frame: '#797e7b',
    trim: '#abb0a3',
  },
  'Cinder March': {
    style: 'stone',
    camber: 0.22,
    wear: 0.5,
    deck: '#686566',
    frame: '#565254',
    trim: '#807b77',
  },
} as const satisfies Record<(typeof regions)[keyof typeof regions], BridgeDesign>;

export function bridgeDesignFor(name: string | undefined) {
  if (name && Object.hasOwn(regionalBridges, name))
    return regionalBridges[name as keyof typeof regionalBridges];
}

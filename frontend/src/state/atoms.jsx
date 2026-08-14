import { atom } from 'recoil';
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';




export const userAtom = atom({
  key: 'userAtom',
  default: null
}) 



export const accessTokenAtom = atom({
  key: "accessTokenAtom",
  default: null,      
});


export const isAuthLoadingAtom = atom({
  key: 'isAuthLoading',
  default: true,
})


export const componentFormState = atom({
  key: 'componentFormState',
  default: {
    type: '',
    name: '',
    package: '',
    mpn: '', // Manufacturer Part Number (On-package number)
    description: '',
    quantity: 0,
    designator: '',
    operatingRange: { min: '', max: '' },
    files: { datasheet: null, footprint: null, symbol: null, model3d: null }
  },
});
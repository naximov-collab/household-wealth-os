/**
 * Notice every write to localStorage, in every browser.
 *
 * Assigning `localStorage.setItem = fn` only works in Chromium/WebKit, which
 * make it an own property. Firefox follows the Web IDL rule for Storage:
 * the assignment stores an *item* called "setItem" and the real method keeps
 * running, so the hook never fired and Firefox only uploaded changes on the
 * next page load. Wrapping the prototype's methods works everywhere; the
 * callbacks fire only for this storage object (not sessionStorage).
 */

type StorageWriteHooks = {
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
};

export function hookStorageWrites(
  storage: Storage,
  onSet: (key: string) => void,
  onRemove: (key: string) => void,
): StorageWriteHooks {
  const proto = Object.getPrototypeOf(storage) as Storage;
  const protoSet = proto.setItem;
  const protoRemove = proto.removeItem;
  const native: StorageWriteHooks = {
    setItem: (key, value) => protoSet.call(storage, key, value),
    removeItem: (key) => protoRemove.call(storage, key),
  };
  proto.setItem = function setItem(this: Storage, key: string, value: string) {
    protoSet.call(this, key, value);
    if (this === storage) onSet(String(key));
  };
  proto.removeItem = function removeItem(this: Storage, key: string) {
    protoRemove.call(this, key);
    if (this === storage) onRemove(String(key));
  };
  // Firefox kept the old assignments as items holding the function text.
  for (const stray of ["setItem", "removeItem"]) {
    const text = storage.getItem(stray);
    if (text != null && /=>|function/.test(text)) native.removeItem(stray);
  }
  return native;
}

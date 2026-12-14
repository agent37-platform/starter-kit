// A phone may close a backgrounded tab without « pagehide »: there, going to the background sends the pending
// deletions. A computer keeps its ten seconds and « Annuler » while the tab is hidden.
export const sendsOnHide = (visibility: DocumentVisibilityState, coarsePointer: boolean): boolean => visibility === "hidden" && coarsePointer;

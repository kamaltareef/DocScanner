export type PickedFile = { id: number; file: File }

let nextId = 1
export const toPicked = (files: File[]): PickedFile[] => files.map((file) => ({ id: nextId++, file }))

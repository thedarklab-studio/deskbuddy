/**
 * A problem in the settings, said two ways: for someone who edits
 * settings.json by hand (the message), and for someone who changed a box on
 * the page, who never sees the file.
 */
export const problemInSettings = (forTheFile, onThePage) => Object.assign(new Error(forTheFile), { onThePage });

/** The words for the page: its own when the problem has them. */
export const inPageWords = (error) => error.onThePage ?? error.message;

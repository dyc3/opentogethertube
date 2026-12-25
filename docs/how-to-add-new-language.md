# I18n: How to add a new language/locale

Translations are handled by [`gt-vue`](https://generaltranslation.com/docs/vue/v12/quickstart). The English text lives inline in the source code, and each locale has a catalog in `client/src/_gt` that maps a hash of the English text to its translation.

1. Add the locale code to `locales` in `client/gt.config.json`.
2. Run `yarn workspace ott-client i18n:generate`. This creates `client/src/_gt/<locale>.json`, filled with the English text. It doesn't need an account or an API key.
3. Translate the values in that file.
   - **DO NOT** change the keys.
   - Some values are lists containing objects or nested lists. Those are variables and markup. You can move them around to fit the sentence, but only translate the plain text and the contents of `"c"`.
   - Leave anything you can't translate in English.
4. Open `client/src/components/navbar/LocaleSelector.vue`
5. Add the new locale to the locale selector dropdown
   - Look in the component's `script` tag for the `locales` array.

Example:
```json
{
	text: "🇩🇪", // must be an appropriate country flag
	value: "de", // must match the locale code in gt.config.json
},
```

To improve an existing translation, search for it in `client/src/_gt/<locale>.json` and edit the value.

# AddressSearch [(Demo)](https://jsfiddle.net/Zenoo0/tqo1mxsc/)

Address searching with typeaheads and multiple choices

### Doc

* **Installation**

Load the Google Places API and the published AddressSearch files in your HTML.

```html
<link rel="stylesheet" href="https://zenoo.github.io/address-search/address-search.min.css">
<script src="https://maps.googleapis.com/maps/api/js?key=YOUR_API_KEY&libraries=places"></script>
<script src="https://zenoo.github.io/address-search/address-search.min.js"></script>
```

For a bundled application, install `address-searcher`. The package includes TypeScript declarations.

```sh
pnpm add address-searcher
```

```ts
import AddressSearch from 'address-searcher';
import 'address-searcher/address-search.min.css';
```

Load the Google Maps JavaScript API with the Places library before creating an instance.

* **How to use**

Create an [`AddressSearch`](https://zenoo.github.io/address-search/api/classes/AddressSearch.html) instance with an input element or its selector.
```
let address = new AddressSearch('div.with[any="selector"]', options, delay);
// OR
let element = document.querySelector('li.terally[any="thing"]');
let address = new AddressSearch(element, options, delay);
```
* **Options**

You can automatically fill inputs with address informations when the user selects an address.  
To do that, simply add the information type you want and the selector for the input to fill.


The `options` object works as follows
```
// GET THE COMPONENT FULL NAME
typename : 'targetInput[selector]'
// GET THE COMPONENT SHORT NAME
typename_short : 'targetInput[selector]'
```

Available components:
```
{
  street_number: '...',
  route: '...',
  country: '...',
  administrative_area_level_1: '...',
  administrative_area_level_2: '...',
  administrative_area_level_3: '...',
  administrative_area_level_4: '...',
  administrative_area_level_5: '...',
  colloquial_area: '...',
  locality: '...',
  sublocality: '...',
  neighborhood: '...',
  premise: '...',
  subpremise: '...',
  postal_code: '...',
  point_of_interest: '...'
}
```
* **Delay**

You can use the third parameter to enter a delay (ms).  
This delay will be used before displaying Google API predictions after each keypress.  
This can help you mitigate the amount of requests made on your account.


The `delay` parameter works as follows
```
new AddressSearch(element, options, 500);
```
* **Methods**

See the [API reference](https://zenoo.github.io/address-search/api/classes/AddressSearch.html#Methods) for the method definitions.

* **Example**

See this [JSFiddle](https://jsfiddle.net/Zenoo0/tqo1mxsc/) for a working example

## Development

Use Node.js 24 and the pnpm version pinned in `package.json`.

```sh
pnpm install --frozen-lockfile
```

The library source lives in `src/` and the stylesheet source is `address-search.less`. GitHub Actions generates the scripts, stylesheet, TypeScript declarations, and API reference during release.

Release Please opens release PRs from `master`, including for Dependabot's `build(deps)` commits. Merging a release PR builds the tagged source and publishes it to npm using trusted publishing. After npm publishing succeeds, the workflow deploys the browser files and generated API reference to GitHub Pages.

Set the GitHub Pages publishing source to **GitHub Actions**. The npm trusted publisher for `Zenoo/address-search` uses the workflow filename `release-please.yml`. Release Please also needs GitHub Actions permission to create pull requests.

## Authors

* **Zenoo** - *Initial work* - [Zenoo.fr](https://zenoo.fr)

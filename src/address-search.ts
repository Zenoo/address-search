/// <reference types="google.maps" preserve="true" />

/** @inline */
type PlacesStatus = `${google.maps.places.PlacesServiceStatus}`;
/** @inline */
type ComponentTargets = Record<string, string>;
type FormField = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
/** @inline */
type SelectCallback = (this: AddressSearch, address: google.maps.places.PlaceResult) => void;
/** @inline */
type PredictCallback = (this: AddressSearch, value: string, predictions: HTMLUListElement) => void;
/** @inline */
type PlacesErrorCallback = (this: AddressSearch, error: PlacesStatus) => void;

/** @inline */
interface PlacesProvider {
    maps: {
        places: {
            AutocompleteService(): Pick<google.maps.places.AutocompleteService, 'getPlacePredictions'>;
            PlacesService(container: HTMLDivElement): Pick<google.maps.places.PlacesService, 'getDetails'>;
        };
    };
}

/** Adds Google Places suggestions to an address input. */
export class AddressSearch {
    uniqueId?: number;
    /** The selected place, or an empty object before selection. */
    value: google.maps.places.PlaceResult = {};

    private ready = false;
    private input!: HTMLInputElement | HTMLTextAreaElement;
    private lure!: HTMLInputElement | HTMLTextAreaElement;
    private wrapper!: HTMLDivElement;
    private typeahead!: HTMLInputElement;
    private predictions!: HTMLUListElement;
    private fetchPredictions!: ReturnType<PlacesProvider['maps']['places']['AutocompleteService']>;
    private fetchPlace!: ReturnType<PlacesProvider['maps']['places']['PlacesService']>;
    private token!: google.maps.places.AutocompleteSessionToken;
    private cache = new Map<string, google.maps.places.AutocompletePrediction[]>();
    private components = new Map<string, { element: FormField; lure: FormField }>();
    private selectCallbacks: SelectCallback[] = [];
    private predictCallbacks: PredictCallback[] = [];
    private errorCallbacks: PlacesErrorCallback[] = [];
    private timeout?: number;
    private fields = [
        'address_component', 'adr_address', 'alt_id', 'formatted_address', 'geometry',
        'icon', 'id', 'name', 'business_status', 'photo', 'place_id', 'plus_code',
        'scope', 'type', 'url', 'utc_offset_minutes', 'vicinity',
    ];

    /**
     * @param target - The address input or textarea, or a selector that matches it.
     * @param parameters - Address component names mapped to the selectors of fields to fill.
     * @param delay - Milliseconds to wait after typing before requesting suggestions.
     */
    constructor(target: Element | string | null | undefined, parameters: ComponentTargets = {}, private delay?: number) {
        const element = typeof target === 'string' ? document.querySelector(target) : target;
        if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) {
            console.warn(typeof target === 'string' && !element
                ? 'AddressSearch: The selector `' + target + "` didn't match any element."
                : 'AddressSearch: Pass an input or textarea element.');
            return;
        }
        if (element.classList.contains('address-search-input')) {
            console.warn('AddressSearch: The element has already been initialized.');
            return;
        }
        if (!element.parentNode) {
            console.warn('AddressSearch: The input must have a parent element.');
            return;
        }

        this.input = element;
        this.lure = element.cloneNode(true) as typeof this.lure;
        this.uniqueId = document.querySelectorAll('.address-search[data-unique-id]').length + 1;
        this.ready = true;
        this.refreshService();
        this.token = new google.maps.places.AutocompleteSessionToken();
        this.build(element.parentNode, parameters);
        this.listen();
    }

    private build(parent: Node, parameters: ComponentTargets): void {
        this.wrapper = document.createElement('div');
        this.wrapper.className = 'address-search';
        this.wrapper.dataset.uniqueId = String(this.uniqueId);
        parent.insertBefore(this.wrapper, this.input);

        this.typeahead = document.createElement('input');
        this.typeahead.className = this.input.className;
        this.typeahead.classList.add('address-search-typeahead');
        this.typeahead.tabIndex = -1;
        const typeaheadLure = this.typeahead.cloneNode(true) as HTMLInputElement;
        typeaheadLure.classList.add('lure');

        this.lure.classList.add('address-search-lure');
        this.lure.tabIndex = -1;
        this.input.classList.add('address-search-input');
        this.input.removeAttribute('id');
        this.input.removeAttribute('name');

        this.predictions = document.createElement('ul');
        this.predictions.className = 'address-search-predictions';
        this.wrapper.append(typeaheadLure, this.typeahead, this.lure, this.input, this.predictions);

        for (const [component, selector] of Object.entries(parameters)) {
            const element = document.querySelector(selector);
            if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement)) {
                console.warn('AddressSearch: The selector `' + selector + '` must match a form field.');
                continue;
            }
            const lure = element.cloneNode(true) as FormField;
            lure.removeAttribute('id');
            lure.removeAttribute('name');
            lure.className = 'address-search-lure';
            lure.dataset.referTo = String(this.uniqueId);
            lure.tabIndex = -1;
            element.before(lure);
            this.components.set(component, { element, lure });
        }
    }

    private listen(): void {
        this.input.addEventListener('input', () => {
            window.clearTimeout(this.timeout);
            this.value = {};
            const query = this.capitalize(this.input.value);
            this.input.value = query;
            this.lure.value = query;

            if (!query) {
                this.typeahead.value = '';
                this.showPredictions(false);
                return;
            }
            if (this.delay) {
                this.typeahead.value = '';
            }
            const cached = this.cache.get(query);
            if (cached) {
                this.showResults(query, cached);
            } else if (this.delay) {
                this.timeout = window.setTimeout(() => this.getPredictions(query), this.delay);
            } else {
                this.getPredictions(query);
            }
        });

        this.input.addEventListener('keydown', event => {
            if (event instanceof KeyboardEvent && (event.key === 'Tab' || event.key === 'Enter' || event.keyCode === 9 || event.keyCode === 13)) {
                const placeId = this.predictions.firstElementChild?.getAttribute('data-place-id');
                if (this.input.value && placeId) {
                    event.preventDefault();
                    void this.select(placeId).catch(() => undefined);
                } else if (!this.input.value) {
                    event.preventDefault();
                    this.input.blur();
                }
            }
        });

        this.input.addEventListener('blur', () => {
            if (!Object.keys(this.value).length) {
                window.setTimeout(() => {
                    this.input.value = '';
                    this.lure.value = '';
                    this.typeahead.value = '';
                    this.showPredictions(false);
                }, 1);
            }
        });

        this.predictions.addEventListener('mousedown', () => {
            this.predictions.classList.add('clicked');
        });
        this.predictions.addEventListener('click', event => {
            this.predictions.classList.remove('clicked');
            const placeId = event.target instanceof Element
                ? event.target.closest('li')?.getAttribute('data-place-id')
                : null;
            if (placeId) {
                void this.select(placeId).catch(() => undefined);
            }
        });
    }

    private getPredictions(query: string): void {
        this.fetchPredictions.getPlacePredictions({ input: query, sessionToken: this.token }, (predictions, status) => {
            if (query !== this.input.value || !this.ready) {
                return;
            }
            if (status === google.maps.places.PlacesServiceStatus.OK && predictions?.length) {
                this.cache.set(query, predictions);
                this.showResults(query, predictions);
            } else if (status === google.maps.places.PlacesServiceStatus.ZERO_RESULTS) {
                const option = document.createElement('li');
                option.className = 'empty-results';
                option.textContent = 'No address found';
                this.predictions.textContent = '';
                this.predictions.appendChild(option);
                this.typeahead.value = '';
                this.showPredictions(true);
            } else {
                this.predictions.textContent = '';
                console.log(status);
            }
        });
    }

    private showResults(query: string, predictions: google.maps.places.AutocompletePrediction[]): void {
        this.predictions.textContent = '';
        for (const prediction of predictions) {
            const option = document.createElement('li');
            option.dataset.placeId = prediction.place_id;
            option.dataset.placeDescription = this.capitalize(prediction.description);
            const { main_text, secondary_text } = prediction.structured_formatting;
            const main = document.createElement('span');
            main.textContent = main_text;
            option.appendChild(main);
            if (secondary_text) {
                const secondary = document.createElement('span');
                secondary.textContent = secondary_text;
                option.appendChild(secondary);
            }
            this.predictions.appendChild(option);
        }
        const description = this.capitalize(predictions[0].description);
        this.typeahead.value = description.startsWith(query) ? description : '';
        this.showPredictions(true);
        for (const callback of this.predictCallbacks) {
            callback.call(this, query, this.predictions);
        }
    }

    private showPredictions(show: boolean): void {
        this.predictions.classList.toggle('shown', show);
    }

    private capitalize(text: string): string {
        return text.charAt(0).toUpperCase() + text.slice(1);
    }

    private select(placeId: string, triggerCallbacks = true): Promise<void> {
        return new Promise((resolve, reject) => {
            this.fetchPlace.getDetails({ placeId, fields: this.fields, sessionToken: this.token }, (place, status) => {
                if (status !== google.maps.places.PlacesServiceStatus.OK || !place) {
                    this.reportError(status);
                    reject(status);
                    return;
                }
                if (!this.ready) {
                    resolve();
                    return;
                }

                this.token = new google.maps.places.AutocompleteSessionToken();
                this.showPredictions(false);
                this.predictions.textContent = '';
                this.setValue(place);
                this.components.forEach(({ element, lure }, component) => {
                    const short = component.endsWith('_short');
                    const name = short ? component.slice(0, -6) : component;
                    const part = place.address_components?.find(candidate => candidate.types.includes(name));
                    const value = (short ? part?.short_name : part?.long_name) ?? '';
                    element.value = value;
                    lure.value = value;
                    if ('readOnly' in element) {
                        element.readOnly = !!element.value;
                    }
                });
                this.input.blur();
                if (triggerCallbacks) {
                    for (const callback of this.selectCallbacks) {
                        callback.call(this, place);
                    }
                }
                resolve();
            });
        });
    }

    private reportError(status: PlacesStatus): void {
        console.log(status);
        for (const callback of this.errorCallbacks) {
            callback.call(this, status);
        }
    }

    /**
     * Adds a callback to run after an address is selected.
     * @param callback - Receives the selected address, with the widget as `this`.
     */
    onSelect(callback: SelectCallback): this {
        if (this.ready) this.selectCallbacks.push(callback);
        return this;
    }

    /** Removes all selection callbacks. */
    offSelect(): this {
        this.selectCallbacks = [];
        return this;
    }

    /**
     * Adds a callback to run when suggestions are displayed, including suggestions served from the cache.
     * @param callback - Receives the user's input and the list element containing the suggestions, with the widget as `this`.
     */
    onPredict(callback: PredictCallback): this {
        if (this.ready) this.predictCallbacks.push(callback);
        return this;
    }

    /** Removes all prediction callbacks. */
    offPredict(): this {
        this.predictCallbacks = [];
        return this;
    }

    /**
     * Adds a callback to run when a place lookup fails.
     * @param callback - Receives the Google Places status, with the widget as `this`.
     */
    onError(callback: PlacesErrorCallback): this {
        if (this.ready) this.errorCallbacks.push(callback);
        return this;
    }

    /** Removes all error callbacks. */
    offError(): this {
        this.errorCallbacks = [];
        return this;
    }

    /**
     * Updates the input from a place or selects the first result for a query.
     * @param value - An address query to look up or a Google Places result to set directly.
     * @param triggerCallbacks - Run selection callbacks when a query resolves.
     */
    setValue(value: string | google.maps.places.PlaceResult, triggerCallbacks = true): void {
        if (!this.ready) return;
        if (typeof value === 'string') {
            this.fetchPredictions.getPlacePredictions({ input: value }, (predictions, status) => {
                if (!this.ready) return;
                if (status === google.maps.places.PlacesServiceStatus.OK && predictions?.length) {
                    void this.select(predictions[0].place_id, triggerCallbacks).catch(() => undefined);
                } else {
                    this.reportError(status);
                }
            });
        } else {
            this.value = value;
            this.input.value = value.formatted_address ?? '';
            this.lure.value = this.input.value;
            this.typeahead.value = '';
        }
    }

    /**
     * Looks up and selects a place.
     * @param placeId - The Google Places ID of the address to select.
     * @param triggerCallbacks - Run selection callbacks when the place resolves.
     * @returns A promise that rejects with the Google Places status if the lookup fails.
     */
    setPlace(placeId: string, triggerCallbacks = true): Promise<void> {
        return this.ready ? this.select(placeId, triggerCallbacks) : Promise.resolve();
    }

    /** Clears the current address. */
    reset(): this {
        this.setValue({});
        return this;
    }

    /** Recreates the default Google Places services and clears cached suggestions. */
    refreshService(): this {
        if (this.ready) {
            this.fetchPredictions = new google.maps.places.AutocompleteService();
            this.fetchPlace = new google.maps.places.PlacesService(document.createElement('div'));
            this.cache.clear();
        }
        return this;
    }

    /**
     * Replaces the Google Places service factories and clears cached suggestions.
     * @param googleService - The provider whose factories create the prediction and place details services.
     */
    useService(googleService: PlacesProvider): this {
        if (this.ready) {
            this.fetchPredictions = googleService.maps.places.AutocompleteService();
            this.fetchPlace = googleService.maps.places.PlacesService(document.createElement('div'));
            this.cache.clear();
        }
        return this;
    }

    /**
     * Configures place detail requests.
     * @param fieldList - The names of the fields to request from Google Places.
     */
    setFields(fieldList: string[]): this {
        this.fields = fieldList;
        return this;
    }

    /** Restores the input and removes the suggestion UI. */
    destroy(): void {
        if (this.ready) {
            this.ready = false;
            window.clearTimeout(this.timeout);
            AddressSearch.restoreInput(this.input, this.lure, this.wrapper);
        }
    }

    /**
     * Restores the input and removes the suggestion UI.
     * @param selector - The selector originally used to find the input.
     */
    static destroy(selector: string): void {
        const lure = document.querySelector(selector);
        const input = lure?.nextElementSibling;
        const wrapper = input?.closest('.address-search[data-unique-id]');
        if (lure && input?.matches('.address-search-input') && wrapper) {
            AddressSearch.restoreInput(input, lure, wrapper);
        }
    }

    private static restoreInput(input: Element, lure: Element, wrapper: Element): void {
        const name = lure.getAttribute('name');
        if (lure.id) input.id = lure.id;
        if (name) input.setAttribute('name', name);
        input.classList.remove('address-search-input');
        const id = wrapper.getAttribute('data-unique-id');
        document.querySelectorAll('.address-search-lure[data-refer-to="' + id + '"]').forEach(node => node.remove());
        wrapper.replaceWith(input.cloneNode(true));
    }
}

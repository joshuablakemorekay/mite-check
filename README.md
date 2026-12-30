# Mite Check

**[Open the app](https://mite-check.pages.dev)**

A varroa mite record keeper for your phone. Type in how many mites you counted on the board, and it works out the mites per day and charts them through the season.

If you want help counting, it can also look through photos of the board and suggest likely mites. **You** decide which are real.

Varroa is a mite that weakens honey bee colonies. Beekeepers often slide a board under the hive and count the mites that fall on it, then compare the number through the year.

## Recording a count

Enter the date, how many days the board was in and how many mites you found. Fix a mistake with **Edit**, and add treatments to see them marked on the chart.

Records are kept in your browser and work offline. **Save a backup** makes a file you can restore on this phone or another one. Restoring only adds missing records, so it never overwrites what's there. You can also download everything as a spreadsheet.

## Counting from photos

1. Take four photos, one for each quarter of the board.
2. The AI looks through each photo in small overlapping squares.
3. You see a close-up of each spot and tap **Mite** or **Not a mite**.
4. You look over the board yourself and tap any it missed.

The AI runs inside the browser, so photos never leave the phone. After the first visit it's designed to work offline.

## How accurate is the photo helper?

Tested on 14 photos of Spanish boards with 269 mites labelled by people, before any human checking:

| Photo size | Labelled mites the AI pointed out | Suggestions that were right |
|---|---|---|
| 48 megapixels | 84% | 86% |
| 12 megapixels (shrunk from the same photos) | 84% | 87% |

- The AI misses about 1 in 6, which is why step 4 is there.
- The model may have seen some of these photos in training, so new boards could give worse results.
- I chose how sensitive to make it using these same photos.
- It hasn't been tested on UK boards. I plan to try it on my own hive in 2027.

Mite drop is only a rough guide. This isn't a disease test, and a low count doesn't mean a healthy hive.

## What I learned

- **Two sets of labels, two different scores.** The dataset's CSV file is missing 42 mites that are in its XML files. My first scores were wrong until I found that.
- **A model that finds nearly everything can still be a bad counter.** The first one I tried found 99% of the mites, but over half of its suggestions were wrong.
- **The simplest part may be the most useful.** The AI still needs a person to check the whole board, so for one hive, counting by eye may be quicker. That's why the record comes first and the AI is optional.
- **Design around the mistakes.** No model I tried was good enough to count alone, so the person has the final say.

## Run it

```
python serve.py
```

Then open http://localhost:8770. There's nothing to install. To run the tests, use `node --test tests/logic.test.mjs`.

The scripts in `evaluation/` show how the accuracy figures were worked out. They need the dataset and model files linked below.

## Built with

Plain HTML, CSS and JavaScript, with [ONNX Runtime Web](https://onnxruntime.ai/) running the model. Built with AI assistance.

## Credits and licence

- **Model:** [VarroDetector](https://github.com/jodivaso/varrodetector) by Yániz, Casalongue, Martinez-de-Pison, Silvestre, Santolaria, Divasón and the BeeGuards Consortium ([paper](https://doi.org/10.3390/agriculture15090969)), AGPL-3.0. I converted it to ONNX format so it runs in a browser.
- **Test photos:** [Zenodo 10231845](https://zenodo.org/records/10231845), CC BY 4.0. They aren't included here.
- **ONNX Runtime Web:** Microsoft, MIT licence.

This app is free software under the [AGPL-3.0](LICENSE).

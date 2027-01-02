# Marketplace

People share templates, pictures, sounds and other files at `/market`, and use what others share. CANVIO puts nothing in it by itself, so a new server starts with an empty marketplace. CANVIO's own templates are shown below it, marked as made by CANVIO.

It needs the CANVIO server. Anyone who can open the server can look around. Saving, getting, reviewing and publishing need an account.

## Before the first resource

Somebody has to approve what people share. Make your own account an administrator:

```
npm run admin -- you@example.com
```

Administrators find **Review** in the marketplace, and can add reviewers there.

| | Reviewer | Administrator |
| --- | --- | --- |
| Approve, ask for changes, turn down, remove, answer reports, hide reviews | Yes | Yes |
| Feature, verify or block creators, collections, categories, reviewers | | Yes |

Reviewers do not see or decide anything about their own resources. Administrators can, because a small team may have nobody else. Every decision is written down with a name.

## Publishing

1. Choose **Publish to marketplace** in the menu of a project, or **Publish** in the marketplace for files.
2. Add pictures, a name, a description, tags, a category and a licence, and a price if you want one.
3. Confirm that you may share it, and send it in.
4. A reviewer approves it, asks for changes or turns it down, with a reason. Nobody else can see it before it is approved.

**Your project stays private.** The marketplace gets a copy, made at that moment. Your name for the project, its comments, earlier versions and the people in it are not part of it. Notes are left out unless you add them. The people an email goes to, links to your spreadsheets and hidden settings are taken out. What is hidden on a page does go along, and you are told how many of those there are.

**New versions.** Change a resource and send it in again. The approved version stays on the shelves until the new one is approved.

**Taking it back.** You can take a resource off the shelves at any time. People who have it keep it.

| Limit | |
| --- | --- |
| Files in one resource | 60. Their kinds depend on the category |
| Pictures of it | 8 |
| A project, without its media | 40 MB |
| A drawing (SVG) | 1 MB, without code or links |
| Space | What you share counts towards your storage |

## Using

- **Use this template** makes a project of your own. Changing it never changes the original, and a later change to the original never changes yours.
- **Add to my library** puts files in your media library. **Download** saves them, with the licence in a text file beside them.
- What you got stays under **Saved and yours**, with the licence as it was on that day.

## Licences

| Licence | In short |
| --- | --- |
| Personal use | Private projects only |
| Commercial use | Also for business and clients. Not the original files |
| Free with credit | As above, and the maker has to be named |
| Extended use | Also in products for sale |
| Public domain | Anything. Cannot have a price |
| Terms of the maker | Written by the maker |

The page of a resource shows what is allowed and what is not before anybody gets it. Photos and icons that came from another library keep the licence of that library, and are listed with it. These texts are plain summaries. Have them checked by a lawyer before you run a public marketplace.

## Finding

Search looks at names, tags, descriptions, categories and creators, and forgives typing mistakes. **Trending** compares the last seven days with the three weeks before. **For you** uses what you saved, got and follow, on this server only. Words are counted without who searched for them, and are only shown to others after three searches.

## Reviews

Only somebody who got a resource can review it, once, and can change it later. Makers can answer and cannot review their own work. Anybody signed in can mark a review as helpful or report it.

## Copyright claims

Anybody can report a resource, also without an account. A claim about rights asks for the original work, a name, an address and two statements. The contact details are encrypted, shown to reviewers, and deleted a year after the decision.

1. A reviewer can take the resource down while they look.
2. Its maker sees the reason, not who sent it, and can answer.
3. The reviewer removes the resource or puts it back, with a reason. Both sides are told.

This helps you handle claims. It does not replace the steps that the law of your country asks for.

## Numbers

Views, people who got it, saves and followers are counted when they happen. Somebody who looks twice on one day counts once, and makers and reviewers do not count. Counts are kept for about two years. **Creator studio > Numbers** shows them per day and per resource, and as CSV.

## Money

**No payment service is connected.** Makers can set a price, an offer with an end date, or "for members", but nobody can buy anything, and the pages say so. A resource with a price cannot be opened by others until there is a service.

What is ready for one:

- Orders that only count as paid after a signed message from the service, with the right amount and currency.
- Access that starts with that message and ends after a full refund.
- Earnings with sales, refunds, fees and net. New sales are an estimate until the waiting time is over, and only then can be paid out.
- Payouts that are written down before they are sent, so the same money cannot go out twice.

To connect a service, write one adapter in `server/market/providers.mjs`. The file says what it has to do. `CANVIO_MARKET_FEE` sets your share in percent, and `CANVIO_MARKET_HOLD_DAYS` how long a sale waits.

## Limits

- Files are checked by kind and content. There is no virus scanner.
- What somebody has seen or downloaded can be copied. A licence says what is allowed, and cannot prevent it.
- **Website templates** has its place among the categories but stays hidden, because CANVIO has no website builder.
- Reviewers see when a file is the same as one of somebody else, byte for byte. A changed copy is not found.
- It was tested with 5,000 made-up resources on one computer, not with many visitors at once. One person can offer up to 2,000.

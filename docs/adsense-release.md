# AdSense site verification

Store the public publisher ID as `ADSENSE_CLIENT_ID` in Infisical's `prd`
environment. The release forwards it to the Worker. Alternatively, declare
`worker.adsense.publisher_id` in the production environment file at
`libs/infra-shared-ts/tofu/envs/prd.tfvars.json`. A declared publisher takes
precedence over the Infisical setting.

Ad serving defaults to off. After approval, set `worker.adsense.enabled` to
`true` in the environment file.

Use the normal Worker release. The release renderer sets the Worker bindings and
the Worker publishes the Google seller entry at the root `/ads.txt` URL even
with serving disabled. Verify the deployed file before requesting site review:

```sh
bun run --cwd apps/product-ts check:ads-txt https://YOUR-PUBLIC-DOMAIN ca-pub-1234567890123456
```

In AdSense, use **Sites → Ads.txt snippet → Verify → Request review**. Complete
payment and identity setup in Google, apply for H5 Games Ads, and publish the
site's consent settings in Privacy & messaging or your certified CMP. These
account steps happen in Google.

The serving flag is available to the app through the Worker binding. Site
verification can ship with serving disabled. Enable serving after Google approves the site and H5 Games Ads access.

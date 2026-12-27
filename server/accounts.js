// Linked accounts: one person can sign in with GitHub and with Freebuff,
// and both sign-ins then open the same workspaces.
// Workspaces, members and presence stay keyed by one account id.

export function accountForIdentity(provider, providerSub) {
  return provider === "github" ? `github:${providerSub}` : providerSub;
}

export function providerSubOf(provider, user) {
  const sub = typeof user?.sub === "string" ? user.sub : "";
  if (provider === "github") {
    return sub.startsWith("github:") ? sub.slice("github:".length) : sub;
  }
  return sub;
}

/** Map a provider user to the account id that owns its workspaces. */
export async function resolveAccount(store, provider, user) {
  if (!user) return null;
  if (!store || typeof store.accountOf !== "function") return user;
  const providerSub = providerSubOf(provider, user);
  if (!providerSub) return user;
  const account = await store.accountOf(provider, providerSub);
  if (!account || account === user.sub) return user;
  return { ...user, sub: account };
}

/**
 * Join a GitHub sign-in and a Freebuff sign-in under the GitHub account id.
 * Workspaces, member rows and ownership move to that account.
 */
export async function linkProviderAccounts(store, githubUser, freebuffUser) {
  const githubSub = providerSubOf("github", githubUser);
  const freebuffSub = providerSubOf("freebuff", freebuffUser);
  if (!githubSub || !freebuffSub) {
    return { ok: false, status: 400, error: "Sign in with both GitHub and Freebuff first." };
  }
  if (!store || typeof store.accountOf !== "function") {
    return { ok: false, status: 503, error: "Account linking is not set up on this server." };
  }

  const githubAccount = await store.accountOf("github", githubSub);
  const freebuffAccount = await store.accountOf("freebuff", freebuffSub);
  if (githubAccount === freebuffAccount) {
    return {
      ok: true,
      already: true,
      account: githubAccount,
      linked: await store.linkedProviders(githubAccount),
    };
  }

  const githubLinked = await store.linkedProviders(githubAccount);
  const freebuffLinked = await store.linkedProviders(freebuffAccount);
  if (githubLinked.includes("freebuff") || freebuffLinked.length > 0) {
    return {
      ok: false,
      status: 409,
      error: "One of these accounts is already linked to a different account.",
    };
  }

  await store.mergeAccounts(freebuffAccount, githubAccount);
  await store.linkIdentity("github", githubSub, githubAccount);
  await store.linkIdentity("freebuff", freebuffSub, githubAccount);
  return {
    ok: true,
    account: githubAccount,
    linked: await store.linkedProviders(githubAccount),
  };
}

/**
 * Remove one provider from a linked account. The other provider becomes its
 * own account again and keeps all the workspaces. The unlinked provider goes
 * back to its own default account.
 */
export async function unlinkProviderAccount(store, targetProvider, currentProvider, currentUser) {
  if (targetProvider !== "github" && targetProvider !== "freebuff") {
    return { ok: false, status: 400, error: "Choose GitHub or Freebuff to unlink." };
  }
  if (
    !store ||
    typeof store.accountOf !== "function" ||
    typeof store.accountIdentities !== "function" ||
    typeof store.unlinkAccount !== "function"
  ) {
    return { ok: false, status: 503, error: "Account linking is not set up on this server." };
  }

  const currentSub = providerSubOf(currentProvider, currentUser);
  if (!currentSub) {
    return { ok: false, status: 401, error: "Sign in first." };
  }
  const account = await store.accountOf(currentProvider, currentSub);
  const identities = await store.accountIdentities(account);
  const linked = [...new Set(identities.map((identity) => identity.provider))];
  if (!linked.includes(targetProvider)) {
    return {
      ok: false,
      status: 400,
      error: "That sign-in is not linked to this account.",
    };
  }

  const remainingProvider = targetProvider === "github" ? "freebuff" : "github";
  const remaining = identities.find((identity) => identity.provider === remainingProvider);
  if (!remaining) {
    return {
      ok: false,
      status: 409,
      error: "You cannot unlink the only sign-in on this account.",
    };
  }

  const nextAccount = accountForIdentity(remainingProvider, remaining.providerSub);
  if (nextAccount !== account) {
    await store.mergeAccounts(account, nextAccount);
  }
  await store.unlinkAccount(account);
  return {
    ok: true,
    unlinked: targetProvider,
    remaining: remainingProvider,
    account: nextAccount,
  };
}

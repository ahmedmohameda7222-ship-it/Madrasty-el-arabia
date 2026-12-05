// Device-local language preference, never authentication or authorization.
export function offlineLocale(cookie,pathname,savedLocale){
  const preference=cookie.split(";").map(value=>value.trim()).find(value=>/^madrasty-ui-locale=(ar|de)$/.test(value));
  return preference?.split("=")[1]??pathname.match(/^\/(ar|de)(?:\/|$)/)?.[1]??(savedLocale==="de"?"de":"ar");
}

export function offlineHome(locale){
  return `/${locale==="de"?"de":"ar"}/school/home`;
}

export function offlineReturnPath(pathname,locale){
  const prefix=locale==="de"?"de":"ar";
  return /^\/(?:ar|de)?\/?$/.test(pathname)||/^\/(ar|de)\/school\/home\/?$/.test(pathname)
    ? `/${prefix}/account/sign-in` : offlineHome(locale);
}

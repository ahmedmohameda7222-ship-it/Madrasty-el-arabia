import {pathToFileURL} from 'node:url';

const run=(file,grep,env={},trace,expected=1)=>({file,grep,env,trace,expected});
const publicRules=[
  run('ui-native-v2-contract.spec.ts','UI-T01-01 dark New Chat semantic foreground'),
  run('ui-native-v2-states.spec.ts','UI-T06-04 inbox clear retains search focus and keyboard entry'),
  run('ui-native-v2-public.spec.ts','D17 public sign-in|VR07 public settings keeps keyboard focus|D17 public recovery|VR07 public settings uses',{},undefined,7),
  run('ui-native-controls.spec.ts'),run('ui-native-v3-public-sweep.spec.ts',undefined,{},undefined,4),
];
const lane=(project,specs,{trace='retain-on-failure',artifacts=true,engine=project,config='playwright.config.ts'}={})=>({project,specs,trace,artifacts,engine,config});
const finance=(scenario)=>lane('chromium',[run('ui-finance-populated.spec.ts','populated finance: actual synthetic invoices',{QA_FINANCE_SCENARIO:scenario})]);
const inventory=(scope)=>lane('chromium',[run('ui-readiness-routes.spec.ts',undefined,{QA_NATIVE_V3_ROUTE_DISCOVERY:'1',QA_ROUTE_AUDIT_CASE:scope})]);
const financeIos=Object.fromEntries(['admin-de','admin-ar','guardian-de-de','guardian-ar-ar'].flatMap(scenario=>[320,390,430,1280].map(width=>{
  const binding={QA_FINANCE_SCENARIO:scenario,QA_FINANCE_WIDTH:String(width)};
  const routes=scenario.startsWith('admin-')?['finance-reports','invoices','receipts','receipts-view-cashbook','record-payment-advanced-1','issue-invoices','fee-settings']:['finance-reports','invoices'];
  const names=routes.map(route=>`qa-artifacts/ui-after/finance-${scenario}-${route}-${width}-${width===320?'dark':'light'}.png`);
  return [`ios-finance-${scenario}-${width}`,{
    ...lane('iphone-webkit',[
      {...run('ui-finance-mobile-ux.spec.ts',undefined,binding),requiredPngs:names},
      // Held payment guards are isolated in their per-engine lanes.
      run('ui-finance-populated.spec.ts','populated finance: actual synthetic invoices',binding),
    ],{engine:'webkit',config:'ui-finance-ios.config.ts'}),
  }];
})));
const compat=(engine)=>lane(engine,[run('ui-work-queues-ready.spec.ts')],{config:'ui-compatibility.config.ts'});
const guardianScope=(engine,profiles)=>lane(engine,[{
  ...run('ui-guardian-children.spec.ts','linked guardian child is explicit on first visit',{QA_V3_SCOPE_PROFILES:'1'}),
  requiredPngs:profiles.flatMap(profile=>['initial','picker','switched'].map(state=>`qa-artifacts/ui-after/UIX09-guardian-ar-children-${profile}-${state}.png`)),
}]);
const guidedScope=(engine)=>lane(engine,[run('ui-guided-workflows.spec.ts',
  'family-first dashboard opens one guardian-and-children form with optional class selection|the team workspace uses a dark compact directory and offers permanent-password classroom onboarding',{},undefined,2)]);
const advancedPayment=(engine)=>lane(engine,[{
  ...run('ui-finance-populated.spec.ts','UI-T04-05 advanced receipt keeps review and one authoritative completion during Back'),
  requiredPngs:['pending','confirmed'].map(state=>`qa-artifacts/ui-after/payment-back-advanced-${engine}-${state}.png`),
}]);
const lanes=Object.freeze({
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].flatMap(([adapter,engine])=>[
    ['homework-disclosure-'+adapter,lane(engine,[{
      ...run('ui-homework-disclosure-target.spec.ts',undefined,{QA_V3_HOMEWORK_DISCLOSURE_ADAPTER:adapter},'off'),
      requiredPngs:['de','ar'].flatMap(locale=>['expanded','collapsed'].map(stage=>`qa-artifacts/ui-after/homework-disclosure-${adapter}-${locale}-${stage}.png`)),
    }],{trace:'off'})],
    ['invoice-history-disclosure-'+adapter,lane(engine,[{
      ...run('ui-invoice-history-disclosure.spec.ts',undefined,{QA_V3_INVOICE_HISTORY_ADAPTER:adapter},'off'),
      requiredPngs:['de','ar'].map(locale=>`qa-artifacts/ui-after/invoice-history-disclosure-${adapter}-${locale}.png`),
    }],{trace:'off'})],
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'finance-chart-d14-'+adapter,lane(engine,[{
      ...run('ui-finance-overview-chart-d14.spec.ts',undefined,{QA_V3_FINANCE_CHART_D14_ADAPTER:adapter},'off'),
      requiredPngs:['de','ar'].flatMap(locale=>['current','changed-period','reduced'].map(stage=>`qa-artifacts/ui-after/finance-overview-chart-d14-${adapter}-${locale}-${stage}.png`)),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'browser-microphone-denial-'+adapter,lane(engine,[{
      ...run('ui-browser-microphone-denial.spec.ts',undefined,{QA_V3_MIC_PERMISSION_ADAPTER:adapter},'off'),
      requiredPngs:['de','ar'].flatMap(locale=>['denied','text-fallback'].map(stage=>`qa-artifacts/ui-after/browser-mic-denied-${adapter}-${locale}-${stage}.png`)),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].flatMap(([adapter,engine])=>[
    ['family-import-mapping-edit-'+adapter,lane(engine,[{
      ...run('ui-family-import-mapping-edit.spec.ts',undefined,{QA_V3_IMPORT_MAPPING_EDIT_ADAPTER:adapter},'off'),
      requiredPngs:['','-review','-receipt'].map(stage=>`qa-artifacts/ui-after/family-import-mapping-edit-${adapter}${stage}.png`),
    }],{trace:'off'})],
    ['invoice-preview-edit-'+adapter,lane(engine,[{
      ...run('ui-invoice-preview-edit.spec.ts',undefined,{QA_V3_INVOICE_PREVIEW_EDIT_ADAPTER:adapter},'off'),
      requiredPngs:[...['de','ar'].flatMap(locale=>['original','revised'].map(stage=>`qa-artifacts/ui-after/invoice-preview-edit-${adapter}-${locale}-${stage}.png`)),
        `qa-artifacts/ui-after/invoice-preview-edit-${adapter}-ar-issued.png`,
      ],
    }],{trace:'off'})],
  ])),
  'comms-ordinary-scroll-wd':lane('chromium',[{
    ...run('ui-comms-ordinary-scroll-wi.spec.ts','UI-T11-03 desktop ordinary wheel leaves signed Inbox and message actions closed',{QA_V3_COMMS_ORDINARY_SCROLL_PROFILE:'web'},'off'),
    requiredPngs:['inbox','conversation'].map(owner=>`qa-artifacts/ui-after/comms-ordinary-scroll-wd-${owner}-menu.png`),
  }],{trace:'off'}),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'web-staff-clear-'+adapter,lane(engine,[{
      ...run('ui-staff-search-clear.spec.ts',undefined,{QA_V3_STAFF_CLEAR_ADAPTER:adapter},'off'),
      requiredPngs:['de','ar'].flatMap(locale=>['no-match','restored'].map(stage=>`qa-artifacts/ui-after/staff-search-clear-${adapter}-${locale}-${stage}.png`)),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'calendar-remove-dialog-'+adapter,lane(engine,[{
      ...run('ui-calendar-remove-confirmation-priority.spec.ts',undefined,{QA_V3_CALENDAR_REMOVE_ADAPTER:adapter},'off'),
      requiredPngs:['de','ar'].flatMap(locale=>['dialog','confirmed'].map(stage=>`qa-artifacts/ui-after/calendar-remove-${adapter}-${locale}-${stage}.png`)),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'after-active-role-isolation-'+adapter,lane(engine,[
      run('ui-native-v3-role-isolation.spec.ts',undefined,{QA_V3_ROLE_ISOLATION_PROFILE:adapter,QA_V3_ROLE_ISOLATION_RELEASE_ORDER:'after-active'},'off'),
    ],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'calendar-cramped-date-'+adapter,lane(engine,[{
      ...run('ui-calendar-cramped-date-focus.spec.ts',undefined,{QA_V3_CALENDAR_CRAMPED_DATE_ADAPTER:adapter},'off'),
      requiredPngs:['de','ar'].flatMap(locale=>['focused-date','reachable-action'].map(stage=>`qa-artifacts/ui-after/calendar-cramped-date-${adapter}-${locale}-${stage}.png`)),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'profile-confirmation-priority-'+adapter,lane(engine,[{
      ...run('ui-profile-confirmation-priority.spec.ts',undefined,{QA_V3_PROFILE_CONFIRMATION_ADAPTER:adapter},'off'),
      requiredPngs:['de','ar'].map(locale=>`qa-artifacts/ui-after/profile-confirmation-priority-${adapter}-${locale}-dialog.png`),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'homework-create-held-retry-'+adapter,lane(engine,[{
      ...run('ui-homework-create-held-retry.spec.ts',undefined,{QA_V3_HOMEWORK_CREATE_RETRY_ADAPTER:adapter},'off'),
      requiredPngs:['held','rejected','confirmed'].map(stage=>`qa-artifacts/ui-after/homework-create-held-retry-${adapter}-${stage}.png`),
    }],{trace:'off'}),
  ])),
  'calendar-desktop-press-feedback':lane('chromium',[
    run('ui-calendar-desktop-press-feedback.spec.ts',undefined,{},'off'),
  ],{trace:'off'}),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'conversation-menu-edge-'+adapter,lane(engine,[{
      ...run('ui-conversation-menu-edge-profiles.spec.ts',undefined,{QA_V3_CONVERSATION_MENU_EDGE_ADAPTER:adapter},'off',2),
      requiredPngs:['de','ar'].map(locale=>`qa-artifacts/ui-after/conversation-menu-edge-${adapter}-${locale}.png`),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'gradebook-numeric-'+adapter,lane(engine,[{
      ...run('ui-gradebook-numeric-profiles.spec.ts',undefined,{QA_V3_GRADEBOOK_NUMERIC_ADAPTER:adapter},'off'),
      requiredPngs:['de','ar'].flatMap(locale=>['held','confirmed','draft'].map(stage=>`qa-artifacts/ui-after/gradebook-numeric-${adapter}-${locale}-${stage}.png`)),
    }],{trace:'off'}),
  ])),
  'comms-ordinary-scroll-wi':lane('webkit',[{
    ...run('ui-comms-ordinary-scroll-wi.spec.ts',undefined,{},'off'),
    requiredPngs:['inbox','conversation'].map(owner=>`qa-artifacts/ui-after/comms-ordinary-scroll-wi-${owner}-menu.png`),
  }],{trace:'off'}),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'calendar-event-publish-held-retry-'+adapter,lane(engine,[{
      ...run('ui-calendar-event-publish-held-retry.spec.ts',undefined,{QA_V3_CALENDAR_EVENT_PUBLISH_ADAPTER:adapter},'off'),
      requiredPngs:['held','rejected','published'].map(stage=>`qa-artifacts/ui-after/calendar-event-publish-held-retry-${adapter}-${stage}.png`),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'work-queue-numeric-'+adapter,lane(engine,[{
      ...run('ui-work-queue-numeric.spec.ts',undefined,{QA_V3_WORK_QUEUE_NUMERIC_PROFILE:adapter},'off'),
      requiredPngs:['de','ar'].flatMap(locale=>['pending','zero','empty'].map(stage=>`qa-artifacts/ui-after/work-queue-numeric-${adapter}-${locale}-${stage}.png`)),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'class-disclosure-target-'+adapter,lane(engine,[{
      ...run('ui-class-disclosure-target.spec.ts',undefined,{QA_V3_CLASS_DISCLOSURE_ADAPTER:adapter},'off'),
      requiredPngs:[`qa-artifacts/ui-after/class-disclosure-target-${adapter}.png`],
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'academic-report-numeric-'+adapter,lane(engine,[{
      ...run('ui-academic-report-numeric.spec.ts',undefined,{QA_V3_ACADEMIC_REPORT_NUMERIC_ADAPTER:adapter},'off'),
      requiredPngs:['de','ar'].flatMap(locale=>['held','confirmed-zero','unrecorded'].map(stage=>`qa-artifacts/ui-after/academic-report-numeric-${adapter}-${locale}-${stage}.png`)),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries(['android','web'].map(adapter=>[
    'inbox-new-chat-palette-'+adapter,lane('chromium',[{
      ...run('ui-inbox-new-chat-palette.spec.ts',undefined,{QA_V3_INBOX_PALETTE_ADAPTER:adapter},'off'),
      requiredPngs:['light','dark'].flatMap(theme=>['rest','focus','pressed'].map(stage=>`qa-artifacts/ui-after/inbox-new-chat-${adapter}-${theme}-${stage}.png`)),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'staff-cancel-geometry-'+adapter,lane(engine,[{
      ...run('ui-staff-cancel-geometry.spec.ts',undefined,{QA_V3_STAFF_CANCEL_ADAPTER:adapter},'off'),
      requiredPngs:[`qa-artifacts/ui-after/staff-cancel-${adapter}.png`],
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].flatMap(([adapter,engine])=>[
    ['calendar-modal-focus-loop-'+adapter,lane(engine,[{
      ...run('ui-calendar-modal-focus-loop.spec.ts',undefined,{QA_V3_CALENDAR_MODAL_FOCUS_ADAPTER:adapter},'off'),
      requiredPngs:['de','ar'].map(locale=>`qa-artifacts/ui-after/calendar-modal-focus-loop-${adapter}-${locale}.png`),
    }],{trace:'off'})],
    ['clean-tab-context-'+adapter,lane(engine,[{
      ...run('ui-clean-tab-context.spec.ts',undefined,{QA_V3_CLEAN_TAB_CONTEXT_ADAPTER:adapter},'off'),
      requiredPngs:['kinder','attendance'].map(state=>`qa-artifacts/ui-after/clean-tab-context-${adapter}-${state}.png`),
    }],{trace:'off'})],
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'news-publish-held-retry-'+adapter,lane(engine,[{
      ...run('ui-news-publish-held-retry.spec.ts',undefined,{QA_V3_NEWS_PUBLISH_ADAPTER:adapter},'off'),
      requiredPngs:['held','rejected','published'].map(stage=>`qa-artifacts/ui-after/news-publish-held-retry-${adapter}-${stage}.png`),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].flatMap(([adapter,engine])=>[
    ['finance-overview-chart-'+adapter,lane(engine,[{
      ...run('ui-finance-overview-chart.spec.ts',undefined,{QA_V3_FINANCE_CHART_ADAPTER:adapter},'off'),
      requiredPngs:['de','ar'].flatMap(locale=>['populated-reduced','previous-confirmed-zero'].map(stage=>`qa-artifacts/ui-after/finance-overview-chart-${adapter}-${locale}-${stage}.png`)),
    }],{trace:'off'})],
    ['finance-summary-retry-'+adapter,lane(engine,[{
      ...run('ui-finance-summary-network-retry.spec.ts',undefined,{QA_V3_FINANCE_RETRY_ADAPTER:adapter},'off'),
      requiredPngs:['cold','stale','recovered'].map(stage=>`qa-artifacts/ui-after/finance-summary-retry-${adapter}-${stage}.png`),
    }],{trace:'off'})],
    ['payment-held-retry-'+adapter,lane(engine,[{
      ...run('ui-payment-held-retry.spec.ts',undefined,{QA_V3_PAYMENT_RETRY_ADAPTER:adapter},'off'),
      requiredPngs:['held','rejected','confirmed'].map(stage=>`qa-artifacts/ui-after/payment-held-retry-${adapter}-${stage}.png`),
    }],{trace:'off'})],
    ['payment-advanced-held-retry-'+adapter,lane(engine,[{
      ...run('ui-payment-held-retry.spec.ts',undefined,{QA_V3_PAYMENT_RETRY_ADAPTER:adapter,QA_V3_PAYMENT_RETRY_ADVANCED:'1'},'off'),
      requiredPngs:['held','rejected','confirmed'].map(stage=>`qa-artifacts/ui-after/payment-advanced-held-retry-${adapter}-${stage}.png`),
    }],{trace:'off'})],
    ['inbox-archive-'+adapter,lane(engine,[{
      ...run('ui-inbox-archive-semantics.spec.ts',undefined,{QA_V3_INBOX_ARCHIVE_ADAPTER:adapter},'off'),
      requiredPngs:['de','ar'].map(locale=>`qa-artifacts/ui-after/inbox-archive-${adapter}-${locale}.png`),
    }],{trace:'off'})],
    ['inbox-menu-edge-'+adapter,lane(engine,[{
      ...run('ui-inbox-context-menu-edge-profiles.spec.ts',undefined,{QA_V3_INBOX_MENU_EDGE_ADAPTER:adapter},'off',2),
      requiredPngs:['de','ar'].map(locale=>`qa-artifacts/ui-after/inbox-menu-edge-${adapter}-${locale}.png`),
    }],{trace:'off'})],
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'message-held-retry-'+adapter,lane(engine,[{
      ...run('ui-message-held-retry-reaction.spec.ts',undefined,{QA_V3_MESSAGE_RETRY_ADAPTER:adapter},'off'),
      requiredPngs:['held','rejected','reacted'].map(stage=>`qa-artifacts/ui-after/message-held-retry-${adapter}-${stage}.png`),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].flatMap(([adapter,engine])=>[
    ['family-finance-clear-'+adapter,lane(engine,[{
      ...run('ui-family-finance-search-clear.spec.ts',undefined,{QA_V3_FAMILY_FINANCE_CLEAR_ADAPTER:adapter},'off'),
      requiredPngs:['de','ar'].map(locale=>`qa-artifacts/ui-after/family-finance-clear-${adapter}-${locale}.png`),
    }],{trace:'off'})],
    ['comms-long-press-intent-'+adapter,lane(engine,[
      run('ui-comms-long-press-intent-profiles.spec.ts',undefined,{QA_V3_COMMS_LONG_PRESS_ADAPTER:adapter},'off'),
    ],{trace:'off'})],
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'class-monitor-pupil-clear-'+adapter,lane(engine,[{
      ...run('ui-class-monitor-pupil-search-clear.spec.ts',undefined,{QA_V3_MONITOR_PUPIL_CLEAR_ADAPTER:adapter},'off'),
      requiredPngs:['de','ar'].map(locale=>`qa-artifacts/ui-after/class-monitor-pupil-clear-${adapter}-${locale}.png`),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].flatMap(([adapter,engine])=>[
    ['family-group-clear-'+adapter,lane(engine,[{
      ...run('ui-family-group-search-clear.spec.ts',undefined,{QA_V3_FAMILY_GROUP_CLEAR_ADAPTER:adapter},'off'),
      requiredPngs:['de','ar'].map(locale=>`qa-artifacts/ui-after/family-group-clear-${adapter}-${locale}.png`),
    }],{trace:'off'})],
    ['attendance-save-retry-'+adapter,lane(engine,[{
      ...run('ui-attendance-save-held-retry.spec.ts',undefined,{QA_V3_ATTENDANCE_RETRY_ADAPTER:adapter},'off'),
      requiredPngs:['held','rejected','saved'].map(stage=>`qa-artifacts/ui-after/attendance-save-retry-${adapter}-${stage}.png`),
    }],{trace:'off'})],
    ['account-security-mode-'+adapter,lane(engine,[{
      ...run('ui-account-security-modes.spec.ts',undefined,{QA_V3_ACCOUNT_SECURITY_MODE_ADAPTER:adapter},'off'),
      requiredPngs:['de','ar'].map(locale=>`qa-artifacts/ui-after/account-security-mode-${adapter}-${locale}.png`),
    }],{trace:'off'})],
    ['admin-home-reduced-motion-'+adapter,lane(engine,[{
      ...run('ui-admin-home-reduced-motion.spec.ts',undefined,{QA_V3_HOME_REDUCED_MOTION_ADAPTER:adapter},'off'),
      requiredPngs:['no-preference','reduce'].flatMap(mode=>['held','ready'].map(stage=>
        `qa-artifacts/ui-after/admin-home-reduced-motion-${adapter}-${mode}-${stage}.png`)),
    }],{trace:'off'})],
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'family-wizard-back-resume-'+adapter,lane(engine,[{
      ...run('ui-family-wizard-back-resume.spec.ts',undefined,{QA_V3_FAMILY_WIZARD_RESUME_ADAPTER:adapter},'off'),
      requiredPngs:[`qa-artifacts/ui-after/family-wizard-back-resume-${adapter}.png`],
    }],{trace:'off'}),
  ])),
  'calendar-native-press-android':lane('chromium',[
    run('ui-calendar-native-press-feedback.spec.ts',undefined,{},'off'),
  ],{trace:'off'}),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'account-switch-isolation-'+adapter,lane(engine,[
      run('ui-account-switch-isolation.spec.ts',undefined,{QA_V3_ACCOUNT_SWITCH_PROFILE:adapter},'off'),
    ],{trace:'off'}),
  ])),
  'advanced-payment-chromium':advancedPayment('chromium'),
  'advanced-payment-webkit':advancedPayment('webkit'),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].flatMap(([profile,engine])=>[
    ['payment-profile-'+profile,lane(engine,[
      {...run('ui-finance-populated.spec.ts',engine==='webkit'
        ?'UI-T04-05 pending payment guards the explicit Back fallback in WebKit':'UI-T04-05 pending payment rejects same-document Back',
        {QA_V3_PAYMENT_PROFILE:profile}),requiredPngs:[`qa-artifacts/ui-after/payment-profile-${profile}-simple-held.png`]},
    ])],
    ['payment-profile-adv-'+profile,lane(engine,[
      {...run('ui-finance-populated.spec.ts','UI-T04-05 advanced receipt keeps review and one authoritative completion during Back',
        {QA_V3_PAYMENT_PROFILE:profile}),requiredPngs:[`qa-artifacts/ui-after/payment-profile-${profile}-advanced-held.png`]},
    ])],
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'profile-dirty-exit-'+adapter,lane(engine,[{
      ...run('ui-profile-dirty-exit.spec.ts','UI-T04-04 own Profile guards supported exits with no persisted edit',{QA_V3_OWN_PROFILE_ADAPTER:adapter},'off'),
      requiredPngs:[`qa-artifacts/ui-after/profile-dirty-${adapter}-kept.png`],
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['desktop','chromium']].map(([label,engine])=>{
    const adapter=label==='desktop'?'web':label;
    return ['payment-dirty-'+label,lane(engine,[{
      ...run('ui-finance-populated.spec.ts','UI-T04-04 staged payment amount requires explicit discard before returning to invoice',{QA_V3_PAYMENT_PROFILE:adapter},'off'),
      requiredPngs:[`qa-artifacts/ui-after/payment-dirty-${adapter}-kept.png`],
    }],{trace:'off'})];
  })),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'payment-task-shell-'+adapter,lane(engine,[{
      ...run('ui-finance-populated.spec.ts','UI-T04-04 staged payment amount requires explicit discard before returning to invoice',{QA_V3_PAYMENT_PROFILE:adapter,QA_V3_FINANCE_TASK_SHELL:'1'},'off'),
      requiredPngs:[`qa-artifacts/ui-after/finance-task-${adapter}-dirty.png`,`qa-artifacts/ui-after/finance-task-${adapter}-caller.png`],
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'profile-dual-role-'+adapter,lane(engine,[{
      ...run('ui-profile-role-guard.spec.ts',undefined,{QA_V3_PROFILE_ROLE_ADAPTER:adapter},'off'),
      requiredPngs:[`qa-artifacts/ui-after/profile-dual-role-${adapter}-kept.png`],
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'clean-root-reselect-'+adapter,lane(engine,[{
      ...run('ui-root-tab-reselection.spec.ts',undefined,{QA_V3_RESELECT_ADAPTER:adapter},'off'),
      requiredPngs:[`qa-artifacts/ui-after/clean-reselect-${adapter}.png`],
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'clean-detail-reselect-'+adapter,lane(engine,[{
      ...run('ui-detail-tab-reselection.spec.ts',undefined,{QA_V3_RESELECT_ADAPTER:adapter},'off'),
      requiredPngs:['before','after'].map(state=>`qa-artifacts/ui-after/detail-reselect-${adapter}-${state}.png`),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'calendar-dirty-modal-'+adapter,lane(engine,[{
      ...run('ui-calendar-dirty-modal.spec.ts',undefined,{QA_V3_CALENDAR_DIRTY_ADAPTER:adapter},'off'),
      requiredPngs:[`qa-artifacts/ui-after/calendar-dirty-modal-${adapter}-kept.png`],
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'excuse-dirty-return-'+adapter,lane(engine,[{
      ...run('ui-excuse-dirty-return.spec.ts',undefined,{QA_V3_EXCUSE_DIRTY_ADAPTER:adapter},'off'),
      requiredPngs:[`qa-artifacts/ui-after/excuse-draft-return-${adapter}.png`],
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'publishing-dirty-'+adapter,lane(engine,[{
      ...run('ui-publishing-draft-exit.spec.ts',undefined,{QA_V3_PUBLISH_DIRTY_ADAPTER:adapter},'off'),
      requiredPngs:['before','back'].map(state=>`qa-artifacts/ui-after/publishing-dirty-${adapter}-${state}.png`),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'home-pull-exclusions-'+adapter,lane(engine,[{
      ...run('ui-home-pull-exclusions.spec.ts',undefined,{QA_V3_HOME_PULL_ADAPTER:adapter},'off'),
      requiredPngs:[`qa-artifacts/ui-after/home-pull-exclusions-${adapter}.png`],
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium']].map(([adapter,engine])=>[
    'task-pull-exclusion-'+adapter,lane(engine,[{
      ...run('ui-task-pull-exclusion.spec.ts',undefined,{QA_V3_TASK_PULL_ADAPTER:adapter},'off'),
      requiredPngs:[`qa-artifacts/ui-after/task-pull-exclusion-${adapter}.png`],
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium']].map(([adapter,engine])=>[
    'task-pending-pull-'+adapter,lane(engine,[{
      ...run('ui-task-pending-pull.spec.ts',undefined,{QA_V3_TASK_PULL_ADAPTER:adapter},'off'),
      requiredPngs:[`qa-artifacts/ui-after/task-pending-pull-${adapter}.png`],
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium']].map(([adapter,engine])=>[
    'populated-inbox-pull-'+adapter,lane(engine,[{
      ...run('ui-populated-inbox-pull.spec.ts',undefined,{QA_V3_POPULATED_PULL_ADAPTER:adapter},'off'),
      requiredPngs:['held','settled'].map(state=>`qa-artifacts/ui-after/populated-pull-${adapter}-${state}.png`),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium']].map(([adapter,engine])=>[
    'more-authorized-pull-'+adapter,lane(engine,[{
      ...run('ui-more-authorized-pull.spec.ts',undefined,{QA_V3_MORE_PULL_ADAPTER:adapter},'off'),
      requiredPngs:[`qa-artifacts/ui-after/more-authorized-pull-${adapter}.png`],
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'preferences-draft-language-'+adapter,lane(engine,[{
      ...run('ui-preferences-vertical.spec.ts','UI-T04-10',{QA_V3_PREFS_VERTICAL_ADAPTER:adapter},'off'),
      requiredPngs:[`qa-artifacts/ui-after/preferences-draft-language-${adapter}.png`],
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium']].map(([adapter,engine])=>[
    'preferences-dirty-pull-'+adapter,lane(engine,[{
      ...run('ui-preferences-vertical.spec.ts','UI-T08-10',{QA_V3_PREFS_VERTICAL_ADAPTER:adapter},'off'),
      requiredPngs:[`qa-artifacts/ui-after/preferences-dirty-pull-${adapter}.png`],
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'admissions-draft-language-'+adapter,lane(engine,[{
      ...run('ui-admissions-draft-language.spec.ts',undefined,{QA_V3_ADMISSION_LANGUAGE_ADAPTER:adapter},'off'),
      requiredPngs:[
        ...['admissions','import'].map(target=>`qa-artifacts/ui-after/${target}-draft-language-${adapter}.png`),
        ...(adapter==='web'?[]:[`qa-artifacts/ui-after/import-draft-language-${adapter}-320.png`]),
      ],
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].flatMap(([adapter,engine])=>[
    ['class-dirty-exit-'+adapter,lane(engine,[{
      ...run('ui-class-dirty-exit.spec.ts',undefined,{QA_V3_CLASS_DIRTY_ADAPTER:adapter},'off'),
      requiredPngs:[`qa-artifacts/ui-after/class-dirty-${adapter}-disclosure.png`],
    }],{trace:'off'})],
    ['bank-dirty-exit-'+adapter,lane(engine,[{
      ...run('ui-bank-dirty-exit.spec.ts',undefined,{QA_V3_BANK_DIRTY_ADAPTER:adapter},'off'),
      requiredPngs:['staged','kept'].map(stage=>`qa-artifacts/ui-after/bank-dirty-${adapter}-${stage}.png`),
    }],{trace:'off'})],
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'fee-settings-dirty-exit-'+adapter,lane(engine,[{
      ...run('ui-fee-settings-dirty-exit.spec.ts',undefined,{QA_V3_FEE_SETTINGS_DIRTY_ADAPTER:adapter},'off'),
      requiredPngs:['staged','kept'].map(stage=>`qa-artifacts/ui-after/fee-settings-dirty-${adapter}-${stage}.png`),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'payer-dirty-exit-'+adapter,lane(engine,[{
      ...run('ui-payer-dirty-exit.spec.ts',undefined,{QA_V3_PAYER_DIRTY_ADAPTER:adapter},'off'),
      requiredPngs:['staged','kept'].map(stage=>`qa-artifacts/ui-after/payer-dirty-${adapter}-${stage}.png`),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'invoice-correction-dirty-exit-'+adapter,lane(engine,[{
      ...run('ui-invoice-correction-dirty-exit.spec.ts',undefined,{QA_V3_INVOICE_CORRECTION_DIRTY_ADAPTER:adapter},'off'),
      requiredPngs:['staged','kept'].map(stage=>`qa-artifacts/ui-after/invoice-correction-dirty-${adapter}-${stage}.png`),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'roster-transfer-dirty-exit-'+adapter,lane(engine,[{
      ...run('ui-roster-transfer-dirty-exit.spec.ts',undefined,{QA_V3_ROSTER_TRANSFER_DIRTY_ADAPTER:adapter},'off'),
      requiredPngs:['staged','kept'].map(stage=>`qa-artifacts/ui-after/roster-transfer-dirty-${adapter}-${stage}.png`),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'roster-dirty-action-switch-'+adapter,lane(engine,[{
      ...run('ui-roster-dirty-action-switch.spec.ts',undefined,{QA_V3_ROSTER_DIRTY_SWITCH_ADAPTER:adapter},'off'),
      requiredPngs:['staged','guard','kept','withdrawal'].map(stage=>`qa-artifacts/ui-after/roster-dirty-action-switch-${adapter}-${stage}.png`),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'roster-withdrawal-dirty-exit-'+adapter,lane(engine,[{
      ...run('ui-roster-withdrawal-dirty-exit.spec.ts',undefined,{QA_V3_ROSTER_WITHDRAWAL_DIRTY_ADAPTER:adapter},'off'),
      requiredPngs:['staged','kept'].map(stage=>`qa-artifacts/ui-after/roster-withdrawal-dirty-${adapter}-${stage}.png`),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'class-rollover-dirty-exit-'+adapter,lane(engine,[{
      ...run('ui-class-rollover-dirty-exit.spec.ts',undefined,{QA_V3_CLASS_ROLLOVER_DIRTY_ADAPTER:adapter},'off'),
      requiredPngs:['staged','kept'].map(stage=>`qa-artifacts/ui-after/class-rollover-dirty-${adapter}-${stage}.png`),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'class-teacher-dirty-exit-'+adapter,lane(engine,[{
      ...run('ui-class-teacher-dirty-exit.spec.ts',undefined,{QA_V3_CLASS_TEACHER_DIRTY_ADAPTER:adapter},'off'),
      requiredPngs:['staged','kept'].map(stage=>`qa-artifacts/ui-after/class-teacher-dirty-${adapter}-${stage}.png`),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'inbox-search-clear-'+adapter,lane(engine,[{
      ...run('ui-inbox-search-clear-profiles.spec.ts',undefined,{QA_V3_INBOX_SEARCH_CLEAR_ADAPTER:adapter},'off'),
      requiredPngs:['no-match','restored'].map(stage=>`qa-artifacts/ui-after/inbox-search-clear-${adapter}-${stage}.png`),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].flatMap(([adapter,engine])=>[
    ['directory-search-clear-'+adapter,lane(engine,[{
      ...run('ui-directory-search-clear-profiles.spec.ts',undefined,{QA_V3_DIRECTORY_SEARCH_CLEAR_ADAPTER:adapter},'off'),
      requiredPngs:['no-match','restored'].map(stage=>`qa-artifacts/ui-after/directory-search-clear-${adapter}-${stage}.png`),
    }],{trace:'off'})],
    ['calendar-localized-close-'+adapter,lane(engine,[{
      ...run('ui-calendar-localized-close-profiles.spec.ts',undefined,{QA_V3_CALENDAR_LOCALIZED_CLOSE_ADAPTER:adapter},'off'),
      requiredPngs:[`qa-artifacts/ui-after/calendar-eyebrow-${adapter}-de.png`,
        `qa-artifacts/ui-after/calendar-eyebrow-${adapter}-ar.png`,
        `qa-artifacts/ui-after/calendar-localized-close-${adapter}-ar.png`],
    }],{trace:'off'})],
  ])),
  'inbox-axis-lock-android':lane('chromium',[
    run('ui-inbox-axis-lock-android.spec.ts',undefined,{},'off'),
  ],{trace:'off'}),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'notice-deeplink-return-'+adapter,lane(engine,[
      run('ui-notice-deeplink-return-profiles.spec.ts',undefined,{QA_V3_NOTICE_DEEPLINK_ADAPTER:adapter},'off'),
    ],{trace:'off'}),
  ])),
  'inbox-real-focus-android':lane('chromium',[{
    ...run('ui-inbox-axis-lock-android.spec.ts',undefined,{QA_V3_INBOX_TRUSTED_BLUR_ONLY:'1'},'off'),
    headed:true,
  }],{trace:'off'}),
  'inbox-real-focus-android-x11':lane('chromium',[{
    ...run('ui-inbox-axis-lock-android.spec.ts',undefined,{QA_V3_INBOX_TRUSTED_BLUR_ONLY:'1',QA_V3_INBOX_OS_FOCUS:'1'},'off'),
    headed:true,
  }],{trace:'off'}),
  'home-authorized-android-pull':lane('chromium',[{
    ...run('ui-home-authorized-pull-android.spec.ts',undefined,{},'off'),
    requiredPngs:['qa-artifacts/ui-after/home-authorized-android-pull-held.png'],
  }],{trace:'off'}),
  'calendar-busy-desktop':lane('chromium',[{
    ...run('ui-calendar-preview.spec.ts','UI-T04-05 pending regular calendar update cannot dismiss its real modal',{},'off'),
    requiredPngs:['qa-artifacts/ui-after/calendar-weekdays-held-desktop.png'],
  }],{trace:'off'}),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].flatMap(([adapter,engine])=>[
    ['graded-bulk-save-retry-'+adapter,lane(engine,[{
      ...run('ui-grade-bulk-save-retry.spec.ts',undefined,{QA_V3_GRADE_BULK_RETRY_ADAPTER:adapter},'off'),
      requiredPngs:['held','rejected','committed-held','confirmed'].map(stage=>`qa-artifacts/ui-after/grade-bulk-retry-${adapter}-${stage}.png`),
    }],{trace:'off'})],
    ['exam-choice-hit-target-'+adapter,lane(engine,[{
      ...run('ui-exam-choice-target.spec.ts',undefined,{QA_V3_EXAM_CHOICE_ADAPTER:adapter},'off'),
      requiredPngs:['de','ar'].flatMap(locale=>['label-checked','glyph-unchecked'].map(stage=>`qa-artifacts/ui-after/exam-choice-${adapter}-${locale}-${stage}.png`)),
    }],{trace:'off'})],
    ['record-payment-numeric-'+adapter,lane(engine,[{
      ...run('ui-record-payment-numeric.spec.ts',undefined,{QA_V3_PAYMENT_NUMERIC_ADAPTER:adapter},'off'),
      requiredPngs:['de','ar'].map(locale=>`qa-artifacts/ui-after/record-payment-numeric-${adapter}-${locale}-partial.png`),
    }],{trace:'off'})],
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].flatMap(([adapter,engine])=>[
    ['admin-home-kpi-numeric-'+adapter,lane(engine,[{
      ...run('ui-admin-home-kpi-numeric.spec.ts',undefined,{QA_V3_HOME_KPI_NUMERIC_ADAPTER:adapter},'off'),
      requiredPngs:['de','ar'].flatMap(locale=>['no-preference','reduce'].map(motion=>`qa-artifacts/ui-after/admin-home-kpi-${adapter}-${locale}-${motion}.png`)),
    }],{trace:'off'})],
    ['news-withdraw-browser-confirm-'+adapter,lane(engine,[{
      ...run('ui-news-withdraw-browser-confirm.spec.ts',undefined,{QA_V3_NEWS_WITHDRAW_ADAPTER:adapter},'off'),
      requiredPngs:['de','ar'].flatMap(locale=>['cancelled','withdrawn'].map(stage=>`qa-artifacts/ui-after/news-withdraw-confirm-${adapter}-${locale}-${stage}.png`)),
    }],{trace:'off'})],
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'advanced-payment-choice-target-'+adapter,lane(engine,[{
      ...run('ui-advanced-payment-choice-target.spec.ts',undefined,{QA_V3_ADVANCED_PAYMENT_CHOICE_ADAPTER:adapter},'off'),
      requiredPngs:['de','ar'].flatMap(locale=>['label-checked','local-review','glyph-unchecked'].map(stage=>`qa-artifacts/ui-after/advanced-payment-choice-${adapter}-${locale}-${stage}.png`)),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].flatMap(([adapter,engine])=>[
    ['payment-confirmation-priority-'+adapter,lane(engine,[{
      ...run('ui-payment-confirmation-priority.spec.ts',undefined,{QA_V3_PAYMENT_CONFIRMATION_ADAPTER:adapter},'off'),
      requiredPngs:['de','ar'].map(locale=>`qa-artifacts/ui-after/payment-confirmation-priority-${adapter}-${locale}-dialog.png`),
    }],{trace:'off'})],
    ['news-dirty-confirmation-priority-'+adapter,lane(engine,[{
      ...run('ui-news-dirty-confirmation-priority.spec.ts',undefined,{QA_V3_NEWS_DIRTY_CONFIRMATION_ADAPTER:adapter},'off'),
      requiredPngs:['de','ar'].map(locale=>`qa-artifacts/ui-after/news-dirty-confirmation-${adapter}-${locale}.png`),
    }],{trace:'off'})],
  ])),
  'receipt-reversal-unapply-web':lane('chromium',[{
    ...run('ui-receipt-reversal-unapply.spec.ts',undefined,{},'off'),
    requiredPngs:['returned','held','confirmed'].map(stage=>'qa-artifacts/ui-after/receipt-unapply-wd-'+stage+'.png'),
  }],{trace:'off'}),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].flatMap(([adapter,engine])=>[
    ['header-notice-count-exact-'+adapter,lane(engine,[{
      ...run('ui-header-notification-unread-exact.spec.ts',undefined,{QA_V3_HEADER_NOTICE_COUNT_ADAPTER:adapter},'off'),
      requiredPngs:['de','ar'].flatMap(locale=>[0,100].map(count=>`qa-artifacts/ui-after/header-notice-${adapter}-${locale}-${count}.png`)),
    }],{trace:'off'})],
    ['staff-assignment-choice-target-'+adapter,lane(engine,[{
      ...run('ui-staff-assignment-choice-target.spec.ts',undefined,{QA_V3_STAFF_ASSIGNMENT_CHOICE_ADAPTER:adapter},'off'),
      requiredPngs:['de','ar'].flatMap(locale=>['label-checked','glyph-unchecked'].map(stage=>`qa-artifacts/ui-after/staff-assignment-choice-${adapter}-${locale}-${stage}.png`)),
    }],{trace:'off'})],
  ])),
  'receipt-partial-refund-held-android':lane('chromium',[{
    ...run('ui-receipt-partial-refund-held.spec.ts',undefined,{},'off'),
    requiredPngs:['closed','held','confirmed'].map(stage=>'qa-artifacts/ui-after/receipt-partial-refund-wa-'+stage+'.png'),
  }],{trace:'off'}),
  ...Object.fromEntries([['ios','webkit'],['android','chromium']].map(([adapter,engine])=>[
    'bank-current-password-proof-'+adapter,lane(engine,[{
      ...run('ui-bank-current-password-proof.spec.ts',undefined,{QA_V3_BANK_PASSWORD_ADAPTER:adapter},'off'),
      requiredPngs:['review-inert','wrong-no-update','confirmed'].map(stage=>'qa-artifacts/ui-after/bank-password-'+adapter+'-'+stage+'.png'),
    }],{trace:'off'}),
  ])),
  'bank-current-password-proof-web':lane('chromium',[{
    ...run('ui-bank-current-password-proof.spec.ts',undefined,{},'off'),
    requiredPngs:['review-inert','wrong-no-update','confirmed'].map(stage=>'qa-artifacts/ui-after/desktop-bank-password-'+stage+'.png'),
  }],{trace:'off'}),
  'profile-busy-desktop':lane('chromium',[{
    ...run('ui-profile-dirty-exit.spec.ts','UI-T04-05 pending Profile save blocks shell Back until the real write resolves',{QA_V3_OWN_PROFILE_ADAPTER:'web'},'off'),
    requiredPngs:['qa-artifacts/ui-after/profile-save-held-desktop.png'],
  }],{trace:'off'}),
  'grade-busy-desktop':lane('chromium',[{
    ...run('ui-teacher-academic-polish.spec.ts','Teacher can open a homework roster and save zero without grading the second pupil',{QA_V3_EDITOR_WEB_PROFILE:'web',QA_V3_GRADE_PENDING_BACK:'1'},'off'),
    requiredPngs:['qa-artifacts/ui-after/grade-save-held-desktop.png'],
  }],{trace:'off'}),
  ...Object.fromEntries([['ios','webkit'],['android','chromium']].flatMap(([adapter,engine])=>[
    ['calendar-busy-'+adapter,lane(engine,[{
      ...run('ui-calendar-preview.spec.ts','UI-T04-05 pending regular calendar update cannot dismiss its real modal',{QA_V3_CALENDAR_BUSY_ADAPTER:adapter},'off'),
      requiredPngs:[`qa-artifacts/ui-after/calendar-weekdays-held-${adapter}.png`],
    }],{trace:'off'})],
    ['profile-busy-'+adapter,lane(engine,[{
      ...run('ui-profile-dirty-exit.spec.ts','UI-T04-05 pending Profile save blocks shell Back until the real write resolves',{QA_V3_OWN_PROFILE_ADAPTER:adapter},'off'),
      requiredPngs:[`qa-artifacts/ui-after/profile-save-held-${adapter}.png`],
    }],{trace:'off'})],
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium']].map(([adapter,engine])=>[
    'grade-busy-'+adapter,lane(engine,[{
      ...run('ui-teacher-academic-polish.spec.ts','Teacher can open a homework roster and save zero without grading the second pupil',{QA_V3_EDITOR_WEB_PROFILE:adapter,QA_V3_GRADE_PENDING_BACK:'1'},'off'),
      requiredPngs:[`qa-artifacts/ui-after/grade-save-held-${adapter}.png`],
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'grade-individual-save-retry-'+adapter,lane(engine,[{
      ...run('ui-grade-individual-save-retry.spec.ts',undefined,{QA_V3_GRADE_INDIVIDUAL_RETRY_ADAPTER:adapter},'off'),
      requiredPngs:['held','rejected','committed-held','confirmed'].map(stage=>`qa-artifacts/ui-after/grade-individual-retry-${adapter}-${stage}.png`),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].flatMap(([adapter,engine])=>[
    ['calendar-remove-opener-'+adapter,lane(engine,[{
      ...run('ui-calendar-remove-opener-geometry.spec.ts',undefined,{QA_V3_CALENDAR_REMOVE_OPENER_ADAPTER:adapter},'off'),
      requiredPngs:['opener','save'].flatMap(stage=>['de','ar'].flatMap(locale=>['100','200'].map(scale=>
        `qa-artifacts/ui-after/calendar-remove-${stage}-${adapter}-${locale}-${scale}.png`))),
    }],{trace:'off'})],
    ['import-choice-target-'+adapter,lane(engine,[{
      ...run('ui-family-import-choice-target.spec.ts',undefined,{QA_V3_IMPORT_CHOICE_TARGET_ADAPTER:adapter},'off'),
      expected:2,
      requiredPngs:['de','ar'].flatMap(locale=>['label-checked','glyph-unchecked'].map(stage=>
        `qa-artifacts/ui-after/import-choice-target-${adapter}-${locale}-${stage}.png`)),
    }],{trace:'off'})],
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].flatMap(([adapter,engine])=>[
    ['news-publish-teacher-class-'+adapter,lane(engine,[{
      ...run('ui-news-publish-held-retry.spec.ts',undefined,{QA_V3_NEWS_PUBLISH_ADAPTER:adapter,QA_V3_NEWS_PUBLISH_SCOPE:'teacher-class'},'off'),
      requiredPngs:['held','rejected','published'].map(stage=>`qa-artifacts/ui-after/news-publish-held-retry-teacher-class-${adapter}-${stage}.png`),
    }],{trace:'off'})],
    ['inbox-unread-count-exact-'+adapter,lane(engine,[{
      ...run('ui-inbox-unread-count-exact.spec.ts',undefined,{QA_V3_UNREAD_COUNT_ADAPTER:adapter},'off'),
      requiredPngs:['row','tab'].flatMap(owner=>['de','ar'].map(locale=>
        `qa-artifacts/ui-after/inbox-unread-${owner}-${adapter}-${locale}-100.png`)),
    }],{trace:'off'})],
  ])),
  'grade-individual-busy-desktop':lane('chromium',[{
    ...run('ui-teacher-academic-polish.spec.ts','Teacher can open a homework roster and save zero without grading the second pupil',{QA_V3_EDITOR_WEB_PROFILE:'web',QA_V3_GRADE_PENDING_INDIVIDUAL:'1'},'off'),
    requiredPngs:['qa-artifacts/ui-after/grade-individual-save-held-desktop.png'],
  }],{trace:'off'}),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'attendance-browser-history-'+adapter,lane(engine,[{
      ...run('ui-teacher-attendance-polish.spec.ts','Teacher iPhone roster saves above the tab bar and keeps navigation tappable',{QA_V3_EDITOR_WEB_PROFILE:adapter,QA_V3_ATTENDANCE_REAL_HISTORY:'1'},'off'),
      requiredPngs:[`qa-artifacts/ui-after/attendance-browser-history-${adapter}.png`],
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium']].map(([adapter,engine])=>[
    'grade-individual-busy-'+adapter,lane(engine,[{
      ...run('ui-teacher-academic-polish.spec.ts','Teacher can open a homework roster and save zero without grading the second pupil',{QA_V3_EDITOR_WEB_PROFILE:adapter,QA_V3_GRADE_PENDING_INDIVIDUAL:'1'},'off'),
      requiredPngs:[`qa-artifacts/ui-after/grade-individual-save-held-${adapter}.png`],
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries(['android','web'].map(adapter=>[
    'attendance-pending-role-'+adapter,lane('chromium',[{
      ...run('ui-teacher-attendance-polish.spec.ts','UI-T04-05 pending attendance open defers an available role exit without a duplicate sheet',{QA_V3_ATTENDANCE_PENDING_ROLE_ADAPTER:adapter},'off'),
      requiredPngs:[`qa-artifacts/ui-after/attendance-pending-${adapter}-guarded.png`],
    }],{trace:'off'}),
  ])),
  'calendar-day-busy-desktop':lane('chromium',[{
    ...run('ui-calendar-preview.spec.ts','UI-T04-05 pending calendar day exception retains its staged edit during Back',{},'off'),
    requiredPngs:['qa-artifacts/ui-after/calendar-day-held-desktop.png','qa-artifacts/ui-after/calendar-day-language-held-desktop.png','qa-artifacts/ui-after/calendar-day-language-saved-desktop.png'],
  }],{trace:'off'}),
  ...Object.fromEntries([['ios','webkit'],['android','chromium']].map(([adapter,engine])=>[
    'calendar-day-busy-'+adapter,lane(engine,[{
      ...run('ui-calendar-preview.spec.ts','UI-T04-05 pending calendar day exception retains its staged edit during Back',{QA_V3_CALENDAR_DAY_BUSY_ADAPTER:adapter},'off'),
      requiredPngs:[`qa-artifacts/ui-after/calendar-day-held-${adapter}.png`,`qa-artifacts/ui-after/calendar-day-language-held-${adapter}.png`,`qa-artifacts/ui-after/calendar-day-language-saved-${adapter}.png`],
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries([['ios','webkit'],['android','chromium'],['web','chromium']].map(([adapter,engine])=>[
    'grade-dirty-history-'+adapter,lane(engine,[{
      ...run('ui-teacher-academic-polish.spec.ts','Teacher can open a homework roster and save zero without grading the second pupil',{QA_V3_EDITOR_WEB_PROFILE:adapter,QA_V3_GRADE_DIRTY_HISTORY:'1'},'off'),
      requiredPngs:[`qa-artifacts/ui-after/grade-dirty-history-${adapter}.png`],
    }],{trace:'off'}),
  ])),
  'guided-scope-chromium':guidedScope('chromium'),
  'guided-scope-webkit':guidedScope('webkit'),
  ...Object.fromEntries([['chromium','android'],['chromium','web'],['webkit','ios']].map(([engine,profile])=>[
    'role-isolation-'+engine+'-'+profile,lane(engine,[
      run('ui-native-v3-role-isolation.spec.ts',undefined,{QA_V3_ROLE_ISOLATION_PROFILE:profile}),
    ])
  ])),
  ...Object.fromEntries(['chromium','webkit'].map(engine=>['held-scope-revoke-'+engine,lane(engine,[
    run('ui-guided-workflows.spec.ts','student relationship Back preserves family context and guardian access changes persist across roles',{QA_V3_HELD_SCOPE_REVOKE:'1'}),
  ])])),
  'held-scope-revoke-desktop':lane('chromium',[{
    ...run('ui-guided-workflows.spec.ts','student relationship Back preserves family context and guardian access changes persist across roles',{QA_V3_HELD_SCOPE_REVOKE:'1',QA_V3_HELD_REVOKE_DESKTOP:'1'},'off'),
    requiredPngs:['qa-artifacts/ui-after/desktop-revoke-forbidden-while-held.png','qa-artifacts/ui-after/desktop-revoke-forbidden-after-release.png'],
  }],{trace:'off'}),
  ...financeIos,
  'compat-firefox':compat('firefox'),
  'compat-webkit':compat('webkit'),
  'contact-refresh-chromium':lane('chromium',[run('ui-contact-refresh.spec.ts',undefined,{},undefined,7)]),
  'contact-refresh-webkit':lane('webkit',[run('ui-contact-refresh.spec.ts',undefined,{},undefined,7)]),
  'contact-refresh-webkit-stable':lane('webkit',[run('ui-contact-refresh.spec.ts','^(?!.*settings signs out only the current session).*$',{},undefined,6)]),
  ...Object.fromEntries([['ios','webkit'],['android','chromium']].map(([profile,engine])=>[
    'pull-boundary-'+profile,lane(engine,[{
      ...run('ui-pull-refresh-boundary.spec.ts',undefined,{QA_V3_PULL_BOUNDARY_PROFILE:profile},'off'),
      requiredPngs:[`qa-artifacts/ui-after/pull-boundary-${engine}-capped.png`],
    }],{trace:'off'}),
  ])),
  'contact-gestures-chromium':lane('chromium',[run('ui-contact-refresh.spec.ts','Kontakt keeps its outer header fixed|uses one header and surface across the school roles',{},undefined,2)]),
  'contact-gestures-webkit':lane('webkit',[run('ui-contact-refresh.spec.ts','Kontakt keeps its outer header fixed|uses one header and surface across the school roles',{},undefined,2)]),
  'contact-session-chromium':lane('chromium',[run('ui-contact-refresh.spec.ts','settings signs out',{},undefined,2)]),
  'contact-session-webkit':lane('webkit',[run('ui-contact-refresh.spec.ts','settings signs out',{},undefined,2)]),
  'contact-session-webkit-current':lane('webkit',[run('ui-contact-refresh.spec.ts','settings signs out only the current session')]),
  'guardian-preferences-chromium':lane('chromium',[run('ui-contact-refresh.spec.ts','guardian uses one grouped settings screen with logout at the bottom')]),
  'core-chromium':lane('chromium',[...publicRules,
    run('ui-native-v2-public.spec.ts','D17 real offline connection',{},undefined,2),
    run('ui-finance-populated.spec.ts','UI-T04-05 pending payment rejects same-document Back'),
    run('ui-native-reference-voice.spec.ts','controlled microphone PCM preview pauses, resumes, plays and discards',{QA_NATIVE_V3_RECORDING_BACK:'1'},'retain-on-failure')],{trace:'off'}),
  'core-webkit':lane('webkit',publicRules,{trace:'off'}),
  'legacy-communication-pilot-inbox':lane('webkit',[run('ui-thread-inbox.spec.ts',undefined,{},'off',3)],{trace:'off'}),
  'legacy-communication-pilot-chat':lane('webkit',[run('ui-communication-chat.spec.ts',undefined,{},'off',17)],{trace:'off'}),
  'legacy-communication-webkit':lane('webkit',[
    run('ui-thread-inbox.spec.ts',undefined,{},'off',3),
    run('ui-communication-chat.spec.ts',undefined,{},'off',17),
  ],{trace:'off'}),
  // Exact pilot only; Full still owns the same case in each shared Core browser stack.
  ...Object.fromEntries(['chromium','webkit'].map(engine=>[
    'sign-in-motion-pilot-'+engine,lane(engine,[{
      ...publicRules.find(spec=>spec.file==='ui-native-controls.spec.ts'),
      requiredPngs:['light','dark-reduced-motion'].map(state=>`qa-artifacts/ui-after/UIX03-sign-in-ar-390-${state}.png`),
    }],{trace:'off'}),
  ])),
  ...Object.fromEntries(['chromium','webkit'].map(engine=>[
    'public-sign-in-zoom-'+engine,lane(engine,[{
      ...run('ui-public-sign-in-zoom.spec.ts',undefined,{QA_V3_PUBLIC_SIGN_IN_ZOOM_EVIDENCE:'1'},'off',1),
      requiredPngs:['de','ar'].flatMap(locale=>[1,2].map(scale=>`qa-artifacts/ui-after/sign-in-${engine}-${locale}-zoom-${scale}.png`)),
    }],{trace:'off'}),
  ])),
  'payment-back-webkit':lane('webkit',[{
    ...run('ui-finance-populated.spec.ts','UI-T04-05 pending payment guards the explicit Back fallback in WebKit'),
    requiredPngs:['pending','confirmed'].map(state=>`qa-artifacts/ui-after/payment-back-webkit-${state}.png`),
  }]),
  'guardian-reference':lane('webkit',[run('ui-native-reference-capture.spec.ts','capture authenticated Kinder reference evidence')]),
  ...Object.fromEntries([['ios','webkit'],['android','chromium']].map(([adapter,engine])=>[
    'teacher-phone-visual-'+adapter,lane(engine,[{
      ...run('ui-teacher-visual-polish.spec.ts',undefined,{QA_V3_TEACHER_VISUAL_ADAPTER:adapter},'off'),
      requiredPngs:['de-light','ar-dark'].flatMap(scene=>[320,390].map(width=>`qa-artifacts/ui-after/teacher-academics-${adapter}-${scene}-${width}.png`)),
    }],{trace:'off'}),
  ])),

  ...Object.fromEntries(['chromium','webkit'].map(engine=>['attendance-pending-'+engine,lane(engine,[
    {...run('ui-teacher-attendance-polish.spec.ts','UI-T04-05 pending attendance open defers an available role exit without a duplicate sheet'),
      requiredPngs:[`qa-artifacts/ui-after/attendance-pending-${engine}-guarded.png`]},
  ])])),
  'teacher-attendance':lane('chromium',[run('ui-attendance-ready.spec.ts')]),
  ...Object.fromEntries(['chromium','webkit'].map(engine=>['attendance-dirty-'+engine,lane(engine,[{
    ...run('ui-teacher-attendance-polish.spec.ts','Teacher iPhone roster saves above the tab bar and keeps navigation tappable',{QA_V3_ATTENDANCE_DIRTY_BACK:'1'}),
    requiredPngs:[`qa-artifacts/ui-after/attendance-dirty-${engine}-restored.png`],
  }])])),
  'teacher-scope-webkit':lane('webkit',[run('ui-teacher-academic-polish.spec.ts','Teacher offering selectors show the selected context at 320px')]),
  'teacher-scope-chromium':lane('chromium',[{
    ...run('ui-teacher-academic-polish.spec.ts','Teacher offering selectors show the selected context at 320px',{QA_V3_TEACHER_SCOPE_PROFILES:'1'}),
    requiredPngs:['android','web'].flatMap(adapter=>['initial','switched'].map(state=>`qa-artifacts/ui-after/teacher-scope-${adapter}-${state}.png`)),
  }]),
  ...Object.fromEntries(['android','web'].map(profile=>['editor-dirty-'+profile,lane('chromium',[
    {...run('ui-teacher-academic-polish.spec.ts','Teacher can open a homework roster and save zero without grading the second pupil',{
      QA_V3_EDITOR_WEB_PROFILE:profile,QA_V3_GRADE_DIRTY_BACK:'1',QA_V3_INDIVIDUAL_DIRTY:'1',
    }),requiredPngs:['qa-artifacts/ui-after/grade-dirty-chromium-kept.png']},
    {...run('ui-teacher-attendance-polish.spec.ts','Teacher iPhone roster saves above the tab bar and keeps navigation tappable',{
      QA_V3_EDITOR_WEB_PROFILE:profile,QA_V3_ATTENDANCE_DIRTY_BACK:'1',
    }),requiredPngs:['qa-artifacts/ui-after/attendance-dirty-chromium-restored.png']},
  ])])),
  ...Object.fromEntries(['android','web'].map(profile=>['attendance-editor-replay-'+profile,lane('chromium',[
    {...run('ui-teacher-attendance-polish.spec.ts','Teacher iPhone roster saves above the tab bar and keeps navigation tappable',{
      QA_V3_EDITOR_WEB_PROFILE:profile,QA_V3_ATTENDANCE_DIRTY_BACK:'1',
    }),requiredPngs:['qa-artifacts/ui-after/attendance-dirty-chromium-restored.png']},
  ])])),
  'teacher-assessment':lane('webkit',[run('ui-teacher-academic-polish.spec.ts','Teacher exam editing and reviewed publication remain separate from Parent result visibility')]),
  ...Object.fromEntries(['chromium','webkit'].map(engine=>['grade-dirty-'+engine,lane(engine,[{
    ...run('ui-teacher-academic-polish.spec.ts','Teacher can open a homework roster and save zero without grading the second pupil',{QA_V3_GRADE_DIRTY_BACK:'1',...(engine==='webkit'?{QA_V3_EDITOR_WEB_PROFILE:'ios',QA_V3_INDIVIDUAL_DIRTY:'1'}:{})}),
    requiredPngs:[`qa-artifacts/ui-after/grade-dirty-${engine}-kept.png`],
  }])])),
  'finance-admin-de':finance('admin-de'),
  'finance-admin-ar':finance('admin-ar'),
  'finance-guardian-de':finance('guardian-de-de'),
  'finance-guardian-ar':finance('guardian-ar-ar'),
  'guardian-navigation':lane('chromium',[run('ui-native-reference-overlay.spec.ts')]),
  'guardian-scope-chromium':guardianScope('chromium',['390-android','1280-web']),
  'guardian-scope-webkit':guardianScope('webkit',['390-ios']),
  ...Object.fromEntries(['chromium','webkit'].flatMap(engine=>[
    ['role-pages-'+engine,lane(engine,[run('role-pages.spec.ts',undefined,{},undefined,9)],{trace:'off',artifacts:false})],
    ['sign-in-errors-'+engine,lane(engine,[run('ui-sign-in-errors.spec.ts',undefined,{},undefined,7)],{trace:'off',artifacts:false})],
    ['session-expiry-'+engine,lane(engine,[{
      ...run('ui-finance-populated.spec.ts','UI-T04-05 session expiry hides the pending receipt before its request is released',{},'off'),
      requiredPngs:[`qa-artifacts/ui-after/payment-expired-${engine}-signed-out.png`],
    }],{trace:'off'})],
  ])),
  'account-recovery':lane('chromium',[run('ui-native-v3-recovery.spec.ts',undefined,{},undefined,2)],{trace:'off',artifacts:false}),
  'inbox-vertical-intent-android':lane('chromium',[run('ui-comms-long-press-vertical.spec.ts',undefined,{},'off')],{trace:'off'}),
  'inbox-gestures':lane('chromium',[run('ui-native-v3-gestures.spec.ts',undefined,{},undefined,2)]),
  'inventory-teacher':inventory('teacher:teacher:de'),
  'inventory-guardian':inventory('guardian-ar:guardian:de'),
  'inventory-admin':inventory('admin:admin:ar'),
});
export function getWebLane(id){
  if(!Object.hasOwn(lanes,id))throw new Error(`Unknown V3 web lane: ${JSON.stringify(id)}`);
  return structuredClone(lanes[id]);
}
export function listWebMatrix(){return Object.keys(lanes).map(id=>({lane:id,project:lanes[id].project,engine:lanes[id].engine,artifacts:lanes[id].artifacts}));}
if(import.meta.url===pathToFileURL(process.argv[1]??'').href){
  if(process.argv[2]!=='matrix'||process.argv.length!==3)throw new Error('Usage: web-selection.mjs matrix');
  console.log(JSON.stringify({include:listWebMatrix()}));
}

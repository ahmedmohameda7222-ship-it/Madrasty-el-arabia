# Madrasty El Arabia — خطة التنفيذ البصري من Apple Developer

> التنفيذ بعد طلب منفصل من صاحب المشروع. عند بدء التنفيذ استخدم Superpowers Executing Plans، وسجّل حالة كل مهمة ودليلها في ملفات المتابعة.

**الهدف** — تطبيق إرشادات Apple Developer المنطبقة على كل شاشات Madrasty على iPhone وiPad، بنفس الوظائف ومسارات الاستخدام الحالية.

**البنية** — التطبيق الحالي على أجهزة Apple هو Web/PWA مبني بـNext.js وReact وCSS. إرشادات Apple تصف النتيجة وتجربة الاستخدام. التقنيات الأصلية مثل SwiftUI وUIKit وLiquid Glass الأصلي ترتبط بالتطبيقات المبنية بتلك الأطر. في الـPWA نختار المقابل الذي يمكن التحقق منه في Safari، ونسجّل سلوك النظام الذي يحتاج دليلًا فعليًا. طبقة التنقّل والعناصر المشتركة تخدم الأدوار كلها، وكل مجموعة شاشات لها مراجعة منفصلة فوقها.

**المواصفة الداخلية** — استخدم [DESIGN_SPEC](../../visual-polish/DESIGN_SPEC.md) و[IMPLEMENTATION_PLAN](../../visual-polish/IMPLEMENTATION_PLAN.md) و[INVENTORY](../../visual-polish/INVENTORY.md) و[STATUS](../../visual-polish/STATUS.md) و[HANDOFF](../../visual-polish/HANDOFF.md) لتحديد هوية Madrasty ونطاق الشاشات والوظائف. مصادر الحكم على تصميم Apple في هذه الخطة هي صفحات Apple Developer الرسمية حصريًا، بالنسخة المتاحة وقت إعداد الخطة في 28 نوفمبر 2026.

## نطاق التنفيذ

- يغطي Admin وTeacher وGuardian، الأدوار محدودة الصلاحية، الشاشات العامة، تسجيل الدخول والإعدادات، والتفاصيل والحوارات والقوائم والأعمال غير المتصلة. يبدأ تنفيذ الويب على iPhone، ثم يراجع نفس التطبيق على iPad. Android Compose خارج نطاق خطة Apple هذه.
- كود الخادم، قواعد العمل، الصلاحيات، الدفع والحسابات، ملف الفاتورة PDF، وقواعد الروابط والرجوع وترتيب التنقل وحفظ التركيز والتمرير حدود ثابتة. شعار المدرسة ورسومات النوت بوك تبقى ضمن هوية المحتوى، مع الوضع الداكن المعتمد في المشروع.
- اللقطة المحلية عند كتابة الخطة على الفرع visual-polish/premium عند 3b921aab4639c6234be9ee810fbead52cd744b9f وفيها تعديلات قائمة قبل هذه الجولة. عند التنفيذ ثبّت هوية خط الأساس والمرشح وحافظ على تعديلات المستخدم. ابدأ بالنسخة المحلية وبيانات المدرسة التجريبية.
- السجل الحالي فيه 130 مشهدًا مكتشفًا، منها 85 Web و45 Android. رقم 85 نقطة انطلاق للحصر. بعض الصفوف Web تقنية أو تستلزم تحديد الانطباق على Apple، وبعض الصفوف الواحدة تشمل حالات كثيرة. كل شاشة ومسار واستعلام وحالة لازم يحصل على قرار موثّق. السجل الحالي فيه أدلة جزئية ولا يحتوي على مشاهد مقفلة بالكامل.
- أي مقاس أو توقيت لازم يتسجّل معه المصدر والوحدة وحالته. نستخدم 44×44 CSS px هدفًا هندسيًا للـPWA لمقابلة توصية Apple العامة 44×44 pt للأزرار، ثم نقيسه على iPhone. حجم الأيقونة المرئي مستقل عن مساحة اللمس. [Apple Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons) · [Apple Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility)
- Typography مرجعها الأدوار المنشورة في Apple. في فئة Large الافتراضية، Large Title ‏34/41 pt، Title 2 ‏22/28 pt، Body ‏17/22 pt. أدوار الأرقام في Madrasty تتبع ترتيب أهمية المحتوى، ونعتمد الحجم على ظهوره بمقاسات متعددة. نختبر نص الصفحة عند 200% على الويب، ونختبر إعدادات Larger Text التي تظهر فعليًا في Safari والـPWA. [Apple Typography](https://developer.apple.com/design/human-interface-guidelines/typography) · [Apple Larger Text](https://developer.apple.com/help/app-store-connect/manage-app-accessibility/larger-text-evaluation-criteria)

## طريقة المراجعة لكل مهمة

1. سجّل المشهد قبل التعديل من التطبيق المحلي الفعلي. اذكر المسار والدور ومقاس الشاشة واتجاه اللغة والمظهر والحالة.
2. ثبّت أي قص أو فقد تركيز أو تغير مسار باختبار محدد في مجموعة QA الموجودة. إذا كانت الملاحظة عن الهرمية أو النغمة البصرية، اربطها بلقطة ومرجع Apple مباشر. استخدم الاختبار لتثبيت القياس المناسب فقط.
3. عدّل المكوّن أو الصفحة في حدود المهمة. احتفظ بالوجهات والأفعال والتسميات ومعاني الحالات. راجع التنفيذ في نافذة موبايل مطابقة، ثم أدخل أدلة الأجهزة الفعلية في مهمة القبول.
4. أعد تشغيل الاختبارات المرتبطة. اربط نتائجها بـCOVERAGE وSTATUS. كل مشهد يحتاج فصلًا بين القياس البصري، أفعال الإدخال والرجوع، ونتائج التقنية أو الجهاز. التزم بمقاسات الويب المختارة للمشروع 320 و390 و430 CSS px، مع AR/DE وLight/Dark وحالات كل مشهد ذات الصلة.
5. راجع خصوصًا الاسم العربي الطويل داخل واجهة ألمانية، الحروف الألمانية الطويلة عند 200%، رقم الفاتورة واليورو داخل RTL، ظهور الكيبورد في شاشة فيها أدوات عائمة، والخروج من الحوارات واستعادة التركيز تحت Reduce Motion.

## P00 وP01 — تثبيت البداية

- [ ] اربط SCENES.json وELEMENTS.json بكل المسارات وبدائل الصلاحيات والاستعلامات والحالات في Web. سجّل أساس الدليل الحالي قبل إضافة مشاهد أو تغيير حالة صف. استخدم سجلًا فيه Scene ID، المسار، الدور، الحالة، الجهاز، اللغة، المظهر، صفحة Apple، الدليل والحكم.
- [ ] احفظ مرجع اتجاه التصميم الحالي وصور المقارنة للمكونات ذات الأولوية. اختبر الشريط الذي جرى تصحيحه في نموذج HTML كفرضية تصميم قبل دمجه في الآب. سجل قرار الشكل المقصود ونتائج الأجهزة عندما تصبح متاحة.
- [ ] جهّز ثلاثة مشاهد جاهزة بالبيانات للأدوار الثلاثة، ومشهدًا عامًا، ومشهد منع صلاحية. اربط كل واحد بالمسار الحقيقي والواجهة التي ستتم مراجعتها.
- [ ] قبول المرحلة يتطلب خط أساس قابل لإعادة الفتح، وصفوفًا قابلة للتتبع دون اعتبار صور المعاينة دليلًا على التطبيق. [Designing for iOS](https://developer.apple.com/design/human-interface-guidelines/designing-for-ios) · [WWDC26 Design principles](https://developer.apple.com/videos/play/wwdc2026/250/)

## P02 — الشريط والتنقّل والثيم

- [ ] راجع Shell.tsx وSchoolLink.tsx وIcon.tsx وschool.css. التبويبات تحتفظ بالوجهات والترتيب الحالي لكل دور، واسم كل تبويب ومؤشره وحالته بعد الرجوع. قارن مع مثال Apple المرئي قبل كتابة CSS.
- [ ] امنح iPhone طبقة tab bar واحدة عائمة فوق المحتوى، مع أيقونات واضحة تالياً لها تسميات مرئية، واختيار واضح يمكن إدراكه باللون وبالمظهر. طبّق الاتجاه المنطقي بالعربي، واجعل موضع آخر سطر قابل للتمرير فوق الشريط. اخفض أو أزل أثر المادة مع إعداد تقليل الشفافية أو زيادة التباين. جرّب الأداة العائمة مع لوحة المفاتيح والورقة والتدوير. افحص iPad على حدة وفق سلوك Layout وTab bars، بما يحفظ وجهات التطبيق ويأخذ مساحة العرض في الحسبان. [HIG Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars) · [HIG Layout](https://developer.apple.com/design/human-interface-guidelines/layout) · [Adopting Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass)
- [ ] في school-tokens.css وschool.css وRoleHero.tsx عرّف أدوار الخط والعناوين والأرقام وحالات الأزرار والأسطح عبر التوكنز القائمة. اجعل الهوية في محتوى المدرسة، والعناوين قصيرة قابلة للتكبير، والمادة الشفافة انتقائية للأدوات. راجع AppSettingsSheet.tsx وMoreBackLink.tsx وMoreGroup.tsx وAsyncSurface.tsx للورقة وحالات التحميل والفوكس. [WWDC26 brand identity](https://developer.apple.com/videos/play/wwdc2026/251/) · [HIG Typography](https://developer.apple.com/design/human-interface-guidelines/typography) · [HIG Materials](https://developer.apple.com/design/human-interface-guidelines/materials)
- [ ] شغّل ui-bottom-nav وui-header وui-more-back وui-navigation-pending وui-native-foundation وui-scope-sheet وui-native-controls. قبول المرحلة يشمل الرجوع للمكان السابق، بقاء التبويبات المصرّح بها، هدف لمس 44×44، وتسميات مقروءة، وكل ده في النموذج الفعلي للأدوار الثلاثة.

## P03 — الصفحات العامة والحساب والهوية

- [ ] راجع routes العامة والمصادقة تحت apps/web/src/app/[locale]، وfeatures/identity خصوصًا AccountPreferences.tsx وSecurityForms.tsx وSessionControls.tsx وProfileEditor.tsx. افتح تسجيل الدخول والاستعادة والتفعيل والرابط المنتهي وMFA والملف والتفضيلات وسيناريو إلغاء الإذن.
- [ ] وحّد ترتيب العناوين، الحقول بتسمياتها، حالة الخطأ والتحميل، زر الإظهار، الورقة ومسار الرجوع بصريًا. جرّب AutoFill والتحكم بلوحة المفاتيح على Safari الموجود على الجهاز. سجل بدقة الحالات التي يستخدم فيها PWA واجهة نظام.
- [ ] قبول المرحلة يتطلب نصًا غير مقصوص في أخطاء الدخول وفي التفضيلات عند التكبير، واستعادة التركيز بعد اختيار اللغة، ومرور فحوص الروابط والمصادقة والسياسات القائمة. [HIG Text fields](https://developer.apple.com/design/human-interface-guidelines/text-fields) · [HIG Entering data](https://developer.apple.com/design/human-interface-guidelines/entering-data) · [HIG Privacy](https://developer.apple.com/design/human-interface-guidelines/privacy)

## P04 وP05 — الرئيسية والمهام والطلاب والأسر

- [ ] في WorkQueues.tsx وSchoolHome.tsx وFamilies.tsx وميزات المدرسة، خلّي لكل صفحة عنصرًا أبرز حسب محتواها. بالأدمن العدد المهم داخل الـHero، بالمدرّس وقت الحصة عند وجودها، وبوليّ الأمر اسم الطفل. حافظ على رسومات المدرسة وعلى الأرقام من بياناتها الفعلية. فرّق بصريًا بين سطرين متشابهين للمدرّس إذا كانت وجهتاهما مختلفتين، من خلال السياق الموجود.
- [ ] راجع More والمهام وكل طوابير الأعمال وواجهات الطلاب والأسر والإضافة والاستيراد والفصول والموظفين. على صفحة الطفل اعرض الاختصارات في مجموعات قابلة للمسح مع بقاء الوجهات. تحقّق من التعديل المحلي الموجود في Families.tsx قبل اعتباره جزءًا من خط الأساس.
- [ ] قبول المرحلة يتطلب تطابق الإجراءات والروابط قبل وبعد في الحالات المرخّصة، مع صفوف قابلة للقراءة على المقاسات الصغيرة. شغّل ui-more-disclosure وui-guardian-children وفحوص القوائم والأسر والأدوار القائمة. [HIG Lists and tables](https://developer.apple.com/design/human-interface-guidelines/lists-and-tables) · [HIG Loading](https://developer.apple.com/design/human-interface-guidelines/loading) · [WWDC26 brand identity](https://developer.apple.com/videos/play/wwdc2026/251/)

## P06 وP07 — الحضور والأوفلاين والأكاديميات

- [ ] راجع DailySheet.tsx وAttendanceHistory.tsx وFamilyExcuse.tsx وواجهات الأوفلاين الموجودة، ثم كل شاشات features/academics. افتح الإدخال والسجل والتفاصيل والمراجعة والتصحيح، الحضور والدرجات والواجبات والامتحانات والتقارير. سجّل النموذج الفارغ وحالة الاستعادة وحالة منع العرض.
- [ ] حدّد موقع التاريخ والفصل والإجراء الرئيسي منطقيًا، مع نفس الواجهات الأصلية لإدخال التاريخ ونفس قواعد الاقتطاع والتنسيق. حالة الحضور أو النشر تظهر بنص أو رمز مفهوم إلى جانب اللون. اعرض حالة الحفظ والانتظار والفشل محليًا دون إظهار تأكيد لم يحدث.
- [ ] قبول المرحلة يتطلب نفس التاريخ والمجال والإجراء والاتجاه بعد الرجوع، وسجلًا واضحًا لحالات الاتصال والانقطاع. شغّل ui-attendance-ready وattendance-offline وملفات ui-visual-polish-p06 وp07 المرتبطة باللقطات. [HIG Pickers](https://developer.apple.com/design/human-interface-guidelines/pickers) · [HIG Progress indicators](https://developer.apple.com/design/human-interface-guidelines/progress-indicators)

## P08 وP09 — الرسائل والبحث والوسائط والتقويم

- [ ] راجع CommunicationHub.tsx وThreadInbox.tsx وContactDirectory.tsx وConversation.tsx وMediaComposer.tsx وNotificationCenter.tsx. اختبر البحث والرسائل والأخبار والحوارات والإشعارات والمرفقات والرفع والتفاصيل. راقب إرسال العينة واختيار الملف وإلغاء الإذن وتقدم الرفع بالبيانات التجريبية حيث ينطبق.
- [ ] راجع Calendar.tsx وCalendar.module.css ومجلد timetable. حدّد التاريخ المختار واليوم الحالي والأحداث بإشارات مفهومة في RTL وLTR. اختبر المقاس الصغير والنص الكبير على كل عنوان يوم، مع أنه يظل واضحًا أي تاريخ ينتمي لأي صف.
- [ ] قبول المرحلة يتطلب أن تبقى الإجراءات الأساسية قابلة للاكتشاف، وأن تظل وسائط المحادثة والكيبورد قابلة للاستخدام والنص مقروءًا. شغّل ملفات ui-visual-polish-p08 وp09. افتح بحثًا ومحادثة وتقويمًا وورقة تفاصيل على iPhone مثبت، مع فحص جهاز العينة للكاميرا والميكروفون والإشعار. [HIG Search fields](https://developer.apple.com/design/human-interface-guidelines/search-fields) · [HIG Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets) · [HIG Notifications](https://developer.apple.com/design/human-interface-guidelines/notifications) · [HIG Playing audio](https://developer.apple.com/design/human-interface-guidelines/playing-audio)

## P10 — الحسابات والفواتير

- [ ] راجع FinanceWorkspace.module.css وInvoiceDetails.tsx وRecordPayment.tsx وكل لوحات features/finance المرتبطة في السجل. افتح لقطات القائمة والرصيد والفلترة والتفاصيل والدفع والمراجعة والإيصالات والبنك والدور محدود الصلاحية بالبيانات التجريبية.
- [ ] أبرز الرصيد؛ الصفوف الثانوية والأرقام تستخدم عرضًا ومحاذاة متسقين. اختبر القراءة مع اليورو والمعرّفات في سياق عربي وألماني، وقارن وضوح المخاطر وموقع الإجراءات. استخدم قرارًا بصريًا واضحًا للزر الأساسي والتعديلات والإلغاء. راجع ظهور وإمكانية الوصول إلى زر تنزيل الفاتورة مع نفس ملف PDF المعتمد.
- [ ] قبول المرحلة يتطلب نفس القيم والإجراء والنتيجة في سيناريوهات البيانات قبل وبعد، وقراءة الرقم وعملته عند النص الكبير. شغّل ui-finance-populated وui-finance-mobile-ux وملفات ui-visual-polish-p10 مع فحوص المالية المتاحة. [HIG Typography](https://developer.apple.com/design/human-interface-guidelines/typography) · [HIG RTL](https://developer.apple.com/design/human-interface-guidelines/right-to-left) · [HIG Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons) · [HIG Alerts](https://developer.apple.com/design/human-interface-guidelines/alerts)

## P11 وP12 — المراجعة العرضية والحركة

- [ ] امشِ على 14 محورًا من الـHIG في القائمة التالية، وارجع للصفحة الرسمية لتثبيت سبب كل تغيير. تأكد من رتبة الخط، الأسماء وصفوف الأيقونات، وضع لوحة المفاتيح، التباين في الفاتح والداكن، VoiceOver وعودة التركيز. راجع الحالات طويلة النص على مقاسي iPhone وiPad.
- [ ] قِس ظهور أول استجابة بعد الضغط والعودة أو اكتمال ظهور المحتوى كملاحظتين مستقلتين. اختبر الضغط السريع، المقاطعة والعودة، التمرير وقدرة الوصول إلى العناصر المتحركة مع Reduce Motion. الحركات المتكررة غير الضرورية تبقى متوقفة، واللمسة تعطي ردًا من غير تأخير التنقل. وثّق اختيار مدة المشروع كقرار تصميم تم اختباره. [HIG Motion](https://developer.apple.com/design/human-interface-guidelines/motion) · [Apple Animate with springs](https://developer.apple.com/videos/play/wwdc2023/10158/)
- [ ] شغّل ui-motion-contract وفحوص الكيبورد والتمرير القائمة. قبول المرحلة يتطلب دليلًا لمس المساحة الفعلية، اختبار وجود حالة مقروءة حتى بدون تأثير الحركة، وفحص الأداء البصري عند الانتقال بين التبويبات والسحب.

### ربط محاور HIG الـ14

| المحور | مراجعة داخل التطبيق | مرجع Apple Developer |
| --- | --- | --- |
| Foundations | اللون والخط والاتجاه والتباين | [Typography](https://developer.apple.com/design/human-interface-guidelines/typography) · [Color](https://developer.apple.com/design/human-interface-guidelines/color) · [RTL](https://developer.apple.com/design/human-interface-guidelines/right-to-left) |
| Project context | التطبيق والأدوار والهوية وحدود المنصة | [WWDC26 brand identity](https://developer.apple.com/videos/play/wwdc2026/251/) |
| Platforms | تكيّف iPhone وiPad وتفضيلات الجهاز | [Designing for iOS](https://developer.apple.com/design/human-interface-guidelines/designing-for-ios) · [Layout](https://developer.apple.com/design/human-interface-guidelines/layout) |
| Inputs | مساحة اللمس والكيبورد والفوكس | [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility) |
| Patterns | أخطاء الإدخال والتحميل والأوفلاين | [Loading](https://developer.apple.com/design/human-interface-guidelines/loading) · [Entering data](https://developer.apple.com/design/human-interface-guidelines/entering-data) |
| Content | القوائم والأصول والجداول والمشاهد | [Lists and tables](https://developer.apple.com/design/human-interface-guidelines/lists-and-tables) |
| Controls | الحقول والفلاتر واختيار التاريخ | [Text fields](https://developer.apple.com/design/human-interface-guidelines/text-fields) · [Pickers](https://developer.apple.com/design/human-interface-guidelines/pickers) |
| Dialogs | الأوراق والتنبيه والإلغاء | [Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets) · [Alerts](https://developer.apple.com/design/human-interface-guidelines/alerts) |
| Layout | التبويبات والمناطق الآمنة والأحجام | [Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars) · [Layout](https://developer.apple.com/design/human-interface-guidelines/layout) |
| Menus | الأزرار وأفعال الصفوف والقوائم | [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons) · [Menus](https://developer.apple.com/design/human-interface-guidelines/menus) |
| Search | إدخال البحث ونتائجه والفراغ | [Search fields](https://developer.apple.com/design/human-interface-guidelines/search-fields) |
| Status | شارات الحالة وتقدم التحميل والرفع | [Progress indicators](https://developer.apple.com/design/human-interface-guidelines/progress-indicators) |
| System | الإشعارات ومفاتيح النظام عند ظهورها | [Notifications](https://developer.apple.com/design/human-interface-guidelines/notifications) |
| Technologies | واجهة الملفات والميكروفون والصوت عند ظهورها | [Privacy](https://developer.apple.com/design/human-interface-guidelines/privacy) · [Playing audio](https://developer.apple.com/design/human-interface-guidelines/playing-audio) |

## P13 — بوابة القبول

- [ ] راجع من التطبيق الحقيقي على iPhone وiPad، بما فيه التثبيت على الشاشة الرئيسية وSafari، الوضعان العمودي والأفقي، VoiceOver، الكتابة بالكيبورد، إعدادات النص الكبير وتقليل الشفافية والحركة. وثّق كل نقص في قدرة المتصفح كحالة مستقلة.
- [ ] راجع كل صف منطبق في سجل المشاهد. سجّل «مقبول» مع دليل لمسار فعلي ومراجعة بصرية، أو «يحتاج معالجة» مع إعادة إنتاج، أو «غير منطبق» مع الدليل والسبب. يبقى أي صف يحتاج جهازًا أو صلاحية أو بيانات في حالة «غير متحقق».
- [ ] شغّل فحص الأنواع وبناء Web والاختبارات ذات الصلة على الإصدار النهائي. راجع مقارنة الوظائف والأذونات والوجهات وملف الفاتورة. حدّث STATUS والمراجعة بالفرع والـcommit ونتائج الاختبارات وجهاز المراجعة.
- [ ] يحسب تحقيق الهدف على أساس **100% من البنود المنطبقة في سجل المشروع لها دليل قبول**. اجعل موافقة الشكل النهائية منفصلة، وبوابات الدمج والنشر وفق تعليمات صاحب المشروع وقت التنفيذ. [Apple Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility) · [Adopting Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass)


## ملحق التنفيذ على Madrasty — الحالات الفعلية وأولوية الإصلاح

### حالة خط الأساس المحلي

المحاولة الجديدة على شاشة الطفل بعرض 390 CSS px وصلت إلى Route فعلي في جلسة وليّ الأمر، ثم ظهر خطأ بناء Turbopack على ملف Next.js الداخلي work-async-storage.external. إعادة التحميل أعطت Internal Server Error. ده مانع معاينة محلي في تشغيل التطوير، ومش حكم على تصميم الشاشة أو الإنتاج. حفظت الخطة أدلة الزيارة البصرية السابقة وقراءة الكود، ولم تغيّر كود التطبيق لعلاج الخطأ.

- [ ] **M01 · فك مانع المعاينة.** أعد تشغيل نفس الفرع مع بيانات الاختبار في سيرفر محلي. تحقّق من استقرار إطار Next في تشغيل التطوير، وافصل أثره باستخدام تشغيل الويب المبني أو نمط Webpack للمقارنة إن بقي خطأ Turbopack. لا تبدأ قياس التصميم فوق صفحة الخطأ. القبول هو فتح شاشة عامة وثلاث صفحات رئيسية للأدوار الثلاثة ووصولها للحالة الجاهزة. دوّن إصدار البناء والبيئة.

### أول دفعة تنفيذ بعد استقرار المعاينة

| البند | الشاشة والدليل | العمل والقبول |
| --- | --- | --- |
| **M02 · P02 · التنقّل المشترك** | كل صفحات المدرسة. من المصدر الحالي، school.css ‏L98 يجعل عناصر .school-body تتوزع في Flex، و‏L105–145 يحجز .school-nav مساحة منفصلة حتى مع الحواف والشفافية في iOS. نموذج HTML المصحح سبق أن عرض الشريط فوق منطقة التمرير. | انقل معالجة iPhone إلى Shell.tsx وschool.css مع إبقاء روابط SchoolLink وحفظ الوجهة والعناصر النشطة. القبول على iPhone هو أن يمر محتوى خلف طبقة الشريط، وآخر صف وفوكس يفضلوا قابلين للوصول فوقه، والكيبورد والمودال لا يحجبان الإجراء. ثبّت نفس عدد التبويبات قبل وبعد حسب الدور، مع قراءة الاسم كاملًا وهدف لمس 44 CSS px. ثبت Material fallback على الجهاز. [Apple Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars) |
| **M03 · P04 · الرئيسية للمدرّس** | TAB-1، /school/home. في المراجعة الحية السابقة بالواجهة الألمانية ظهر صفان بنص Klasse A · Lehrkraft لكن واحد للحضور والثاني للجدول. SchoolHome.tsx ‏L50–59 يغير href وفق kind ويعرض نص الفصل ونوع المستخدم. الملاحظة البصرية كانت من Edge، ويعاد تحققها عرض موبايل على iPhone. | أظهر فرق الوجهة في النص الثانوي المعروض قبل الضغط بعد مراجعة التسميات الحالية. القبول هو تمييز الصفين بالنظر والقراءة، وتطابق href لكل صف واستمرار ترتيب الأفعال. لو للصف وجهتان متطابقتان في بيانات مختلفة، لا تخترع وجهة جديدة. [Apple Lists and tables](https://developer.apple.com/design/human-interface-guidelines/lists-and-tables) |
| **M04 · P04 · الرئيسية والمهام للأدمن** | TAB-1 وWR-016 وطوابير العمل. WorkQueues.tsx يحوي الرقم المجمع وعنوان المدرسة والإجراء. الحالة الجاهزة والتحميل شوهدت جزئيًا في الزيارات السابقة. بقية فروع الأرقام ما زالت مراجعة مطلوبة. | اجعل الرقم المرتبط بأولوية المشهد حقيقيًا وواضحًا داخل RoleHero عند توفره. بيانات الحضور والمالية والأخبار تحت عناوين منطقية. القبول عبر البيانات الجاهزة والمفقودة والأذونات هو عدم إظهار صفر من بيانات فاشلة، ووضوح زر العمل، وبقاء كل الدخول إلى الطوابير والتفاصيل. [Apple Typography](https://developer.apple.com/design/human-interface-guidelines/typography) · [WWDC26 brand identity](https://developer.apple.com/videos/play/wwdc2026/251/) |
| **M05 · P05 · أبنائي وورقة الاختيار** | TAB-4، /school/children. الشكل السابق شوهد بالعربي عند 320 و390، وكان 14 اختصارًا متساوي الوزن على هيئة كبسولات متزاحمة. النسخة المحلية الحالية فيها تعديل في Families.tsx ‏L389 وschool.css ‏L956 لمجموعات صفوف. لم أتمكن من إعادة فتح الشكل الحالي بسبب M01. | افحص التعديل الموجود أولًا. القبول هو ظهور الـ14 وجهة بترتيبها واستعلاماتها، في مجموعات مقروءة، مع الاسم الطويل ورقم الطالب، اختيار طفل ثم العودة عبر الاستعلام، وحالات لا طفل وطفل واحد ومتعدد ومنع التفاصيل. استخدم ui-guardian-children وui-scope-sheet. [Apple Lists and tables](https://developer.apple.com/design/human-interface-guidelines/lists-and-tables) · [Apple Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets) |
| **M06 · P06 · الحضور والسجل بالألماني** | TAB-3 وWR-019. في Edge وقت المراجعة السابقة ظهر تنسيق تاريخ من إعدادات المتصفح بجوار واجهة ألمانية. DailySheet.tsx ‏L95 فيه date مع شرح واضح، وAttendanceHistory.tsx ‏L114–115 فيه حقلا تاريخ. وقتها عرض الأزرار لم يوضح الإجراء الرئيسي. هذا فرق يحتاج تحقق على Safari قبل تصنيفه عيب iPhone. | أظهر التاريخ المقروء محليًا حيث يلزم، مع نفس الـdate picker والقيم ISO. أعطِ إجراء عرض اليوم أولوية بصرية؛ خلي الأوفلاين والسجل بنفس الوجهات. القبول عند 320/200% هو أن التاريخ واسم الزر مقروءان والعودة من السجل تعيد التركيز لنفس الصف. جرّب DE/AR وحالات الحضور المعتمد وغير المتاح. [Apple Pickers](https://developer.apple.com/design/human-interface-guidelines/pickers) · [Apple Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons) |
| **M07 · P08 · التواصل ودليل الأسماء** | TAB-5 وWR-006. في المراجعة المدمجة السابقة، حالة الدردشة الفارغة توجّه المستخدم للدليل، بينما الإنشاء كان زرًا رمزيًا أقل وضوحًا. وصفوف الدليل كانت قريبة من حافة الكارت. توجد مسودة محلية في school.css ‏L808 وL849–855، وموضع الأزرار في CommunicationHub.tsx. | افحص المسودة بصريًا أولًا. القبول هو تمييز إنشاء المحادثة من التحديث مع الاسم القابل للوصول، محاذاة بداية النص والصورة، وفوكس داخل الحافة، ثم التنقل للدليل وإنشاء مسودة فقط مع ظهور حقل الكتابة فوق الكيبورد. راجع أخبار المدرسة الفارغة والممتلئة والبحث. [Apple Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons) · [Apple Search fields](https://developer.apple.com/design/human-interface-guidelines/search-fields) |
| **M08 · P09 · التقويم** | TAB-6. شوهد التقويم الجاهز بالعربي بعرض 390؛ اليوم المحدد له إطار وتوجد وسيلة شرح للدلالات. لم يُثبت عرض 320 على iPhone، مع أن CSS له معالجة خاصة تحت 352. | قِس الأيام كلها عند 320، مع اسم اليوم الكامل وفرق مرئي بين اليوم الحالي والمختار وإشارة الحدث. راجع أسماء الشهور، الاتجاه، اليوم في بداية ونهاية الشبكة، لوحة تفاصيل الحدث، وخيار عرض القائمة الموجود إن انطبق. القبول هو الوصول إلى كل يوم وبقاء حقول الأحداث واضحة. [Apple Layout](https://developer.apple.com/design/human-interface-guidelines/layout) · [Apple Right to left](https://developer.apple.com/design/human-interface-guidelines/right-to-left) |
| **M09 · P10 · الفواتير والمدفوعات** | WR-034 وصفحة التقارير المالية. مشاهدة RTL بعرض 390 أظهرت «رجوع للمزيد» و«رجوع» كعنصري تنقل لهما وزنان مرتفعان فوق رصيد الفاتورة. رصيد اليورو ظاهر في العينة. الكود المعني InvoiceDetails.tsx وMoreBackLink.tsx وFinanceWorkspace.module.css. | اجعل الحركتين قابلتين للتمييز، وافصل أولوية الرصيد وإجراء PDF عن الرجوع. احتفظ بكلا الإجراءين ووجهاتهما. القبول هو مظهر واضح للعنوان والرصيد والعملة ورقم الفاتورة عند 320 و200%، مع مقارنة نفس الفاتورة والـPDF وعدم تغير الناتج المالي. [Apple Hierarchy](https://developer.apple.com/design/human-interface-guidelines/design-principles) · [Apple RTL](https://developer.apple.com/design/human-interface-guidelines/right-to-left) |

أرقام الأسطر لربط الملاحظة باللقطة المحلية، وتُحدث عند بدء تنفيذ المهمة. ترتيب الدفعة M01 ثم M02 ثم دفعات الشاشات حسب الاعتماد. تنفيذ بنود M03–M09 لا يقفل بقية مشاهد نفس المراحل.

### سجل الشاشات الملزم أثناء التنفيذ

القائمة التالية مستخرجة من SCENES.json، بالحالة المسجّلة في COVERAGE.md عند كتابة الإضافة. خانة «جزئي» تعني أن هناك دليلًا سابقًا محدودًا. «مفتوح» تعني أن السجل ما زال يحتاج دليلًا محددًا. المشاهد التقنية تُراجع للانطباق قبل أي تغير بصري. أسماء الاستعلامات مفاتيح مرشحة من السجل، ويؤكد المنفذ كل مفتاح بالمسار واستخدامه الفعلي. للمشهد الواحد توثق الحالات والأدوار المنطبقة في الصف نفسه أو صفوف مشتقة. الملاحظات من M02–M09 لها تحقق جديد بعد M01.


| ID | المرحلة | المسار | متغير الاستعلام | الحالات المسجلة | الدليل السابق |
| --- | --- | --- | --- | --- | --- |
| WEB-.well-known/assetlinks.json-route | P11 | /.well-known/assetlinks.json | — | route | مفتوح |
| WR-001 | P03 | /[locale]/account/preferences | — | Appearance light/dark/system, language, notifications, local preferences, save and error. | جزئي |
| WR-002 | P03 | /[locale]/account/profile | — | Profile names/fields, editable/read-only, long names, save/error. | جزئي |
| WR-003 | P03 | /[locale]/account/security/[action] | token_hash | recover / email / activate; valid, missing, expired, used token, submitting, success, error; never render token. | جزئي |
| WR-004 | P03 | /[locale]/account/security | — | MFA, recovery, email changes, security status, confirmations, restricted session. | جزئي |
| WR-005 | P03 | /[locale]/account/sign-in | android, next | Email/password, password reveal, MFA, invalid credentials, locked/loading, recovery. | جزئي |
| WR-006 | P08 | /[locale]/directory | contact | Directory and compose modes, search, person rows, action menus, start conversation. | جزئي |
| WR-007 | P03 | /[locale]/install | — | iOS PWA instructions, Android download, unavailable/unsupported, desktop. | جزئي |
| WR-008 | P03 | /[locale]/invite | — | Invitation, invalid/expired, identity verification, activation and completion. | جزئي |
| WEB-[locale]-layout | P11 | /[locale] | — | layout | مفتوح |
| WEB-[locale]-not-found | P03 | /[locale] | — | not-found | مفتوح |
| WR-009 | P08 | /[locale]/open-notice/[id] | — | Notification redirect, unauthenticated, inaccessible, invalid; no data leak. | جزئي |
| WR-010 | P03 | /[locale]/open/[kind]/[id] | child, date | Every contract resource kind; signed-out return, invalid, unavailable/denied; destination unchanged. | جزئي |
| WR-011 | P03 | /[locale] | — | Landing, branding, language selection, existing session, initial loading; no added marketing. | جزئي |
| WR-012 | P04 | /[locale]/school/[tab] | add, asOf, batchId, child, class, classId, date, day, guardian, invite, item, link, month, section, set, size, student, thread, view | Expand every tab below; every supported query parameter and permission variant. | جزئي |
| WR-013 | P06 | /[locale]/school/children/[childId]/attendance | row | Child attendance history and details, long names, loading/empty/denied. | جزئي |
| WR-014 | P06 | /[locale]/school/children/[childId]/excuse | date | Existing excuse forms, date, validation, status, retry. | جزئي |
| WR-015 | P04 | /[locale]/school/home/queues/[key] | asOf | Every queue key below; date filter, count, rows, pagination, unavailable, target link. | مفتوح |
| WR-016 | P04 | /[locale]/school/home/tasks | asOf | Task overview, groups, zero/nonzero counts, links and states. | جزئي |
| WEB-[locale]/school-layout | P11 | /[locale]/school | — | layout | مفتوح |
| WEB-[locale]/school-loading | P11 | /[locale]/school | — | loading | جزئي |
| WR-017 | P07 | /[locale]/school/more/academics | activity, child | Teaching/activity list, detail, edit/create, published/draft as currently permitted. | جزئي |
| WR-018 | P05 | /[locale]/school/more/assignments | advanced, class, year | Staff workspace, assignment list, detail, class teacher controls, existing role/access. | جزئي |
| WR-019 | P06 | /[locale]/school/more/attendance/history | class, row | Date/class/child filter, history, rows, details, approval state. | مفتوح |
| WR-020 | P06 | /[locale]/school/more/attendance | class, date | Supervisor review, class/date, draft/submitted/approved and existing actions. | جزئي |
| WR-021 | P10 | /[locale]/school/more/bank | — | Bank data, masked details, edits, MFA, save/errors; no new financial behavior. | جزئي |
| WR-022 | P08 | /[locale]/school/more/broadcasts | announcement | Broadcast list, detail, composer, recipient picker, status and failure. | جزئي |
| WR-023 | P09 | /[locale]/school/more/calendar | — | School year, term, holiday, teaching day, create/edit and date inputs. | جزئي |
| WR-024 | P05 | /[locale]/school/more/classes | student | Classes, enrollments, existing class settings, membership, transfers and status. | جزئي |
| WR-025 | P07 | /[locale]/school/more/curriculum | child, lesson | Subject/lesson, scope, edit, publish, details, existing parent read-only view. | جزئي |
| WR-026 | P10 | /[locale]/school/more/enrollment-stops | request, student | Next-month pause request, queue, detail, resolved, revoke if existing; preserve no-approval policy. | جزئي |
| WR-027 | P07 | /[locale]/school/more/evaluations | child, evaluation | Evaluation list, score/rubric, student selector, editing, results and published states. | جزئي |
| WR-028 | P09 | /[locale]/school/more/events | <inspect dynamic query>, set, size | Event list/detail, add/edit, agenda, status, existing permissions. | جزئي |
| WR-029 | P07 | /[locale]/school/more/exams | child, class, exam | Exam list/detail, grading and marks, published/draft visibility, numeric fields. | جزئي |
| WR-030 | P10 | /[locale]/school/more/fee-settings | student | Fee settings, payer management, automatic billing and bank links, exact effective dates. | جزئي |
| WR-031 | P10 | /[locale]/school/more/finance-reports | asOf, period, status, student | Overview/report/Meine Zahlungen, current/selected month, totals, filters, charts, queues, export. | جزئي |
| WR-032 | P07 | /[locale]/school/more/grading | work | Homework gradebook, pupil rows, selected work, scores, status and actions. | جزئي |
| WR-033 | P07 | /[locale]/school/more/homework | child, work | List/details, assignment, due date, submissions, feedback and published state. | جزئي |
| WR-034 | P10 | /[locale]/school/more/invoices | invoice, period, q, state, student | Search, filter, list, selected invoice/student/period, payment links, PDF, cancellation/reissue. | جزئي |
| WR-035 | P10 | /[locale]/school/more/issue-invoices | period, student | Single pupil/class/school, monthly/extra, missing payer inline, ready/excluded counts, submit/results. | جزئي |
| WR-036 | P08 | /[locale]/school/more/message-reports | — | Moderation queue, reported item, evidence, status, confirm and restrictions. | جزئي |
| WR-037 | P08 | /[locale]/school/more/news | create, item | Feed/managed list, detail, create/edit, draft/published state. | جزئي |
| WR-038 | P08 | /[locale]/school/more/notifications | notice | Unread/read, individual notice, mark-read, settings, resource landing. | جزئي |
| WR-039 | P07 | /[locale]/school/more/oversight | — | Class index, class detail, published grades/evaluations, attendance, oversight empty/denied. | جزئي |
| WR-040 | P10 | /[locale]/school/more/receipts | invoice, listState, month, period, q, receipt, state, student, view | Cashbook view, bank/transfer filters, receipt history/details, allocation, reversal, refund, export. | جزئي |
| WR-041 | P10 | /[locale]/school/more/record-payment | advanced, from, invoice, period, q, state, student | Simple and advanced, cash/bank, full/partial, same payer, invalid/stale, receipt and return context. | جزئي |
| WR-042 | P07 | /[locale]/school/more/reports | child, from, student, to | Academic reports, pupil/date filters, report sections, source links. | جزئي |
| WR-043 | P10 | /[locale]/school/more/stop-reviews | review | Exceptional settlement list/detail, monetary amounts, correction actions and outcomes. | مفتوح |
| WR-044 | P09 | /[locale]/school/more/timetable | child, class, year | Weekly plan, teacher/guardian/admin views, editor, day selection, empty/overlaps. | جزئي |
| WR-045 | P05 | /[locale]/school/students/import | job | Template download, upload, parsing, preview, invalid rows, job status and completion. | جزئي |
| WR-046 | P03 | /[locale]/staff/access | — | Capability controls, roles, permissions, effective dates, save, denied. | جزئي |
| WR-047 | P05 | /[locale]/staff/invitations | batchId, invite | Teacher/staff invitation, list/detail, batch status, resend and expired/bounced. | مفتوح |
| WEB-auth/android/callback-route | P03 | /auth/android/callback | — | route | مفتوح |
| WEB-download/android-route | P03 | /download/android | — | route | مفتوح |
| WEB-install-route | P03 | /install | — | route | مفتوح |
| TAB-1 | P04 | /[locale]/school/home | add, asOf, batchId, child, class, classId, date, day, guardian, invite, item, link, month, section, set, size, student, thread, view | Each role's home, setup-required, populated, low/no data, capability-limited, existing hero artwork. | جزئي |
| TAB-2 | P05 | /[locale]/school/students | add, asOf, batchId, child, class, classId, date, day, guardian, invite, item, link, month, section, set, size, student, thread, view | Family list, child/guardian/link/detail, add, import, direct invitation/batch, searches, filter and all dialogs. | جزئي |
| TAB-3 | P06 | /[locale]/school/attendance | add, asOf, batchId, child, class, classId, date, day, guardian, invite, item, link, month, section, set, size, student, thread, view | Class/date/daily sheet, each row state, details, offline drafts, submission. | جزئي |
| TAB-4 | P05 | /[locale]/school/children | add, asOf, batchId, child, class, classId, date, day, guardian, invite, item, link, month, section, set, size, student, thread, view | Zero/one/many children, selected child, child details and existing shortcuts; linked relationship/privacy. | جزئي |
| TAB-5 | P08 | /[locale]/school/messages | add, asOf, batchId, child, class, classId, date, day, guardian, invite, item, link, month, section, set, size, student, thread, view | Chat/feed sections, thread, pending/failed message, composer, attachments, voice, search. | جزئي |
| TAB-6 | P09 | /[locale]/school/calendar | add, asOf, batchId, child, class, classId, date, day, guardian, invite, item, link, month, section, set, size, student, thread, view | Calendar, selected item, add, read-only and editor; legacy messages calendar redirect. | جزئي |
| TAB-7 | P04 | /[locale]/school/more | add, asOf, batchId, child, class, classId, date, day, guardian, invite, item, link, month, section, set, size, student, thread, view | Every capability-filtered disclosure group and action, account controls, expanded/collapsed. | جزئي |
| WEB-school-home-queues-guardian_links | P04 | /[locale]/school/home/queues/guardian_links | asOf | ready/zero/many/unavailable, exact target, filtering, role restriction. | جزئي |
| WEB-school-home-queues-family_imports | P04 | /[locale]/school/home/queues/family_imports | asOf | ready/zero/many/unavailable, exact target, filtering, role restriction. | جزئي |
| WEB-school-home-queues-class_assignments | P04 | /[locale]/school/home/queues/class_assignments | asOf | ready/zero/many/unavailable, exact target, filtering, role restriction. | جزئي |
| WEB-school-home-queues-bounced_invites | P04 | /[locale]/school/home/queues/bounced_invites | asOf | ready/zero/many/unavailable, exact target, filtering, role restriction. | جزئي |
| WEB-school-home-queues-unapproved_attendance | P04 | /[locale]/school/home/queues/unapproved_attendance | asOf | ready/zero/many/unavailable, exact target, filtering, role restriction. | جزئي |
| WEB-school-home-queues-noncontinuation_requests | P04 | /[locale]/school/home/queues/noncontinuation_requests | asOf | ready/zero/many/unavailable, exact target, filtering, role restriction. | جزئي |
| WEB-school-home-queues-settlement_review | P04 | /[locale]/school/home/queues/settlement_review | asOf | ready/zero/many/unavailable, exact target, filtering, role restriction. | جزئي |
| WEB-account-security-recover | P03 | /[locale]/account/security/recover | token_hash | success + missing/invalid/expired/replayed token. | جزئي |
| WEB-account-security-email | P03 | /[locale]/account/security/email | token_hash | success + missing/invalid/expired/replayed token. | جزئي |
| WEB-account-security-activate | P03 | /[locale]/account/security/activate | token_hash | success + missing/invalid/expired/replayed token. | جزئي |
| WEB-open-notice | P03 | /[locale]/open/notice/[id] | child, date | verify exact resource destination and unavailable/unauthorized state. | جزئي |
| WEB-open-thread | P03 | /[locale]/open/thread/[id] | child, date | verify exact resource destination and unavailable/unauthorized state. | جزئي |
| WEB-open-broadcast | P03 | /[locale]/open/broadcast/[id] | child, date | verify exact resource destination and unavailable/unauthorized state. | جزئي |
| WEB-open-child | P03 | /[locale]/open/child/[id] | child, date | verify exact resource destination and unavailable/unauthorized state. | جزئي |
| WEB-open-attendance | P03 | /[locale]/open/attendance/[id] | child, date | verify exact resource destination and unavailable/unauthorized state. | جزئي |
| WEB-open-exam | P03 | /[locale]/open/exam/[id] | child, date | verify exact resource destination and unavailable/unauthorized state. | جزئي |
| WEB-open-evaluation | P03 | /[locale]/open/evaluation/[id] | child, date | verify exact resource destination and unavailable/unauthorized state. | جزئي |
| WEB-open-activity | P03 | /[locale]/open/activity/[id] | child, date | verify exact resource destination and unavailable/unauthorized state. | جزئي |
| WEB-open-homework | P03 | /[locale]/open/homework/[id] | child, date | verify exact resource destination and unavailable/unauthorized state. | جزئي |
| WEB-open-invoice | P03 | /[locale]/open/invoice/[id] | child, date | verify exact resource destination and unavailable/unauthorized state. | جزئي |
| WEB-open-receipt | P03 | /[locale]/open/receipt/[id] | child, date | verify exact resource destination and unavailable/unauthorized state. | جزئي |
| WEB-open-fee_stop | P03 | /[locale]/open/fee_stop/[id] | child, date | verify exact resource destination and unavailable/unauthorized state. | جزئي |
| WEB-offline-attendance | P06 | /offline/attendance.html | — | Locked, unlocked, saved offline, queued, failed, conflict, reconnect | جزئي |

## مراجعة محلية بعد استعادة تشغيل التطبيق

النسخة التجريبية الفعلية عادت للعرض بعد إعادة تثبيت الاعتماديات وفق lockfile دون تعديل ملفات الحزم. العينات التالية من متصفح على Windows مع عرض موبايل، ومرجع الحكم البصري المحدد لكل بند من Apple Developer. الصور الرقمية من المتصفح توثّق هذه العينات. خصائص Safari المثبت وVoiceOver والمناطق الآمنة تحتاج مراجعة جهاز Apple.

| الدور والمشهد | ما شوهد وما يزال مفتوحًا | المعيار الرسمي |
| --- | --- | --- |
| أدمن، الرئيسية بالألماني، 390 | البيانات ظهرت. عدد المهام والتصنيفات واضحة، والـHero بالنوت بوك موجود. التبويبات الخمسة قِيست 76×52 CSS px تقريبًا. أعلى الشريط يساوي أسفل المحتوى، فيؤكد وجود صف منفصل في العرض المقاس. تنفيذ iPhone العائم ما زال مفتوحًا. | [Apple Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars) |
| أدمن، المهام والطلاب | تاريخ المهام ظهر 11/28/2026 في واجهة ألمانية، ويحتاج مقارنة على Safari قبل حكم خاص بـiPhone. في قائمة الطلاب قصّت قاعدة سطرين نهاية اسم طويل ألماني وآخر عربي عند 390. المعرف بقي ظاهرًا. راجع تمييز اسمين لهما بداية واحدة مع استمرار الاسم الكامل في التفاصيل والقراءة. | [Apple Pickers](https://developer.apple.com/design/human-interface-guidelines/pickers) · [Apple Lists and tables](https://developer.apple.com/design/human-interface-guidelines/lists-and-tables) |
| أدمن، التواصل | القائمة الفارغة شرحت طريقة بدء محادثة. زر الإنشاء أصبح معبأً وله اسم وصول، وفُصل بصريًا عن تحديث البحث. راجع قائمة مليئة والكيبورد وتفاصيل الرسالة على الجهاز قبل الإقفال. | [Apple Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons) · [Apple Search fields](https://developer.apple.com/design/human-interface-guidelines/search-fields) |
| أدمن، الفواتير، 320 و390 | الفاتورة لها إجراء إنشاء بارز واضح. عند 390 انتقل آخر محرف من الرقم المرجعي إلى سطر منفرد، فيحتاج عرضًا يحفظ الرقم كمعرّف مقروء. عند 320 لا يوجد تمرير أفقي للمحتوى، والتبويبات قِيست 62×52 CSS px. الفلاتر طوّلت منطقة المقدمة. راجع الوصول من أعلى الصفحة للنتيجة مع بقاء الفلاتر والإجراءات. | [Apple Typography](https://developer.apple.com/design/human-interface-guidelines/typography) · [Apple Layout](https://developer.apple.com/design/human-interface-guidelines/layout) |
| وليّ أمر، الرئيسية وأبنائي بالعربي، 390 | الاسم العربي الطويل ظهر على سطور. التعديل المحلي عرض 14 رابطًا في أربع مجموعات، مع اتجاه صحيح لسهم الانتقال. شوهدت حالة التحميل والصفحة بعد استقرارها. مراجعة كل وجهة وحالات الطفل تحت النص الكبير والجهاز الفعلي ما زالت مفتوحة. | [Apple RTL](https://developer.apple.com/design/human-interface-guidelines/right-to-left) · [Apple Lists and tables](https://developer.apple.com/design/human-interface-guidelines/lists-and-tables) |
| مدرّس، الرئيسية بالعربي، 390 | صفان «الفصل أ · مدرس» مطابقان بصريًا. الوجهات الظاهرة مختلفة، واحد للحضور والآخر للجدول. يحتاجان سياقًا مقروءًا يوضح الوجهة قبل اللمس. | [Apple Design principles](https://developer.apple.com/design/human-interface-guidelines/design-principles) · [Apple Lists and tables](https://developer.apple.com/design/human-interface-guidelines/lists-and-tables) |
| مدرّس، الحضور والسجل | في العربية ظهر تاريخ متصفح 11/28/2026 ومثال بصيغة عربية تحته. «اعرض اليوم» ومسودات الجهاز والسجل كلها بسطح متقارب. سجل الحضور أظهر الحقول والرسالة الفارغة. المقارنة على Safari مطلوبة مع الحفاظ على أداة التاريخ الأصلية ومعنى القيم. | [Apple Pickers](https://developer.apple.com/design/human-interface-guidelines/pickers) · [Apple Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons) |
| مدرّس، التقويم وتصحيح الواجبات | في تقويم 390 قِيست عينة سبعة أيام 48×44 CSS px، وظهر إطار الاختيار ودليل الرموز. تصحيح الواجبات عرض حقل فصل ورسالة الفراغ. نسخة التقويم عند 320 والنص الكبير، وتفاصيل تصحيح واجب حقيقي على الجهاز ما زالت مفتوحة. | [Apple Layout](https://developer.apple.com/design/human-interface-guidelines/layout) · [Apple Loading](https://developer.apple.com/design/human-interface-guidelines/loading) |

تحقق المتصفح أيضًا من وصول واجهات المدرّس للتقرير والامتحانات والتقييمات والواجبات والأنشطة والمنهج والجدول، بعد الانتظار حتى زوال حالة التحميل حيث ظهرت. ذلك يثبت الوصول وحالة العينة، مع استمرار الحاجة لمسح بصري دقيق وبيانات ممتلئة وأجهزة. هذه الجولة ليست إقفالًا للمراجعة الكاملة.

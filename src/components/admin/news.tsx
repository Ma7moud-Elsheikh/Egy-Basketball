"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMemo, useRef, useState } from "react";
import { Controller, useForm, type Resolver } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { NewsImage } from "@/components/news/news-card";
import { EmptyState } from "@/components/ui/states";
import { newsCategoryFormSchema, newsFormSchema } from "@/lib/admin/schemas";
import { formatMatchTime, formatNumber, formatShortDate } from "@/lib/format";
import type { NewsArticle, NewsCategory } from "@/types";
import { savedWhere, useAdmin } from "./admin-provider";
import { useAdminList } from "./use-admin-list";
import { ImageUploadField } from "./image-upload";
import {
    fromDateTimeLocal,
    matchesSearch,
    newAdminId,
    nowDateTimeLocal,
    slugify,
    textOrNull,
    toDateTimeLocal,
} from "./helpers";
import {
    DeleteAction,
    Field,
    ListCard,
    Modal,
    PageHeader,
    Pagination,
    RowActions,
    SearchInput,
    SearchableSelect,
    SelectField,
    inputClasses,
    paginate,
    pendingSelectionMessage,
} from "./ui";

// News screen: article CRUD with optional links to a competition, club
// and team, plus category management.

const PER_PAGE = 20;

export function NewsScreen() {
    const { dataset, indexes, mode, newsCategoryCounts } = useAdmin();
    const serverList = mode === "database";
    const [query, setQuery] = useState("");
    const [categoryFilter, setCategoryFilter] = useState("");
    const [page, setPage] = useState(1);
    const [articleForm, setArticleForm] = useState<NewsArticle | "new" | null>(null);
    const [categoryForm, setCategoryForm] = useState<NewsCategory | "new" | null>(null);

    const filtered = useMemo(() => {
        if (!dataset) return [];
        return dataset.news
            .filter((article) => {
                if (categoryFilter && article.categoryId !== categoryFilter) {
                    return false;
                }
                return matchesSearch(`${article.title} ${article.excerpt}`, query);
            })
            .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
    }, [dataset, query, categoryFilter]);

    // Database mode: search/filter/sort/pagination in Postgres
    // (Stage 4); local mode keeps the client filter above.
    const remote = useAdminList<NewsArticle>(
        "news",
        {
            q: query,
            page,
            pageSize: PER_PAGE,
            sort: "publishedAt",
            dir: "desc",
            filters: categoryFilter ? { categoryId: categoryFilter } : {},
        },
        serverList,
    );

    if (!dataset || !indexes) return null;

    const pageData = serverList
        ? { items: remote.items, page, pageCount: remote.pageCount, total: remote.total }
        : paginate(filtered, page, PER_PAGE);
    const categoryName = (id: string) =>
        dataset.newsCategories.find((category) => category.id === id)?.name ?? "تصنيف غير معروف";

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="الأخبار"
                description="إدارة الأخبار وربطها ببطولة أو نادٍ أو فريق عشان تظهر في صفحاتهم. التصنيفات بتتدار من نفس الشاشة."
                action={
                    <div className="flex flex-wrap gap-2">
                        <Button variant="secondary" onClick={() => setCategoryForm("new")}>
                            إضافة تصنيف
                        </Button>
                        <Button onClick={() => setArticleForm("new")}>إضافة خبر</Button>
                    </div>
                }
            />

            <section aria-label="تصنيفات الأخبار">
                <h2 className="font-display text-2xl">التصنيفات</h2>
                <span aria-hidden="true" className="mt-2 block h-1 w-14 rounded-full bg-brand" />
                {dataset.newsCategories.length === 0 ? (
                    <EmptyState
                        className="mt-4"
                        title="مفيش تصنيفات أخبار"
                        description="أضف تصنيفًا الأول عشان تقدر تنشر أخبار تحته."
                        action={<Button onClick={() => setCategoryForm("new")}>إضافة تصنيف</Button>}
                    />
                ) : (
                    <ListCard>
                        <ul className="mt-4 divide-y divide-white/5">
                            {dataset.newsCategories.map((category) => {
                                const count =
                                    newsCategoryCounts[category.id] ??
                                    dataset.news.filter(
                                        (article) => article.categoryId === category.id,
                                    ).length;
                                return (
                                    <li
                                        key={category.id}
                                        className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
                                    >
                                        <div className="min-w-0 flex-1 basis-64">
                                            <p className="break-words font-bold">{category.name}</p>
                                            <p className="mt-0.5 text-sm text-ink-soft">
                                                {formatNumber(count)} خبر — /{category.slug}
                                            </p>
                                        </div>
                                        <RowActions onEdit={() => setCategoryForm(category)}>
                                            <DeleteAction
                                                collection="newsCategories"
                                                id={category.id}
                                                label={category.name}
                                                effect="التصنيف هيتشال من العرض المحلي. لو فيه أخبار تحته، الحذف هيتمنع لحد ما تنقل الأخبار أو تحذفها الأول."
                                            />
                                        </RowActions>
                                    </li>
                                );
                            })}
                        </ul>
                    </ListCard>
                )}
            </section>

            <section aria-label="قائمة الأخبار" className="flex flex-col gap-4">
                <h2 className="font-display text-2xl">كل الأخبار</h2>
                <div className="grid gap-3 sm:grid-cols-[1fr_16rem]">
                    <SearchInput
                        busy={serverList && remote.loading}
                        label="بحث في الأخبار"
                        placeholder="ابحث بعنوان الخبر أو ملخصه..."
                        value={query}
                        onChange={(value) => {
                            setQuery(value);
                            setPage(1);
                        }}
                    />
                    <SelectField
                        label="التصنيف"
                        value={categoryFilter}
                        placeholder="كل التصنيفات"
                        options={dataset.newsCategories.map((category) => ({
                            value: category.id,
                            label: category.name,
                        }))}
                        onChange={(value) => {
                            setCategoryFilter(value);
                            setPage(1);
                        }}
                    />
                </div>

                {serverList && remote.error ? (
                    <EmptyState title="تعذّر جلب الأخبار" description={remote.error} />
                ) : serverList && remote.loading && pageData.items.length === 0 ? (
                    <p className="py-10 text-center text-ink-soft" role="status">
                        جارٍ تحميل الأخبار...
                    </p>
                ) : pageData.items.length === 0 ? (
                    <EmptyState
                        title="مفيش أخبار مطابقة"
                        description="جرّب تغيير البحث أو التصنيف، أو أضف خبرًا جديدًا."
                        action={<Button onClick={() => setArticleForm("new")}>إضافة خبر</Button>}
                    />
                ) : (
                    <>
                        <ListCard>
                            <ul className="divide-y divide-white/5">
                                {pageData.items.map((article) => {
                                    const links = [
                                        article.competitionId
                                            ? indexes.competitions.get(article.competitionId)?.name
                                            : null,
                                        article.clubId
                                            ? indexes.clubs.get(article.clubId)?.name
                                            : null,
                                        article.teamId
                                            ? indexes.teams.get(article.teamId)?.name
                                            : null,
                                    ].filter(Boolean);
                                    return (
                                        <li
                                            key={article.id}
                                            className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
                                        >
                                            <NewsImage
                                                article={article}
                                                className="w-24 shrink-0 sm:w-28"
                                                sizes="112px"
                                            />
                                            <div className="min-w-0 flex-1 basis-64">
                                                <p className="break-words font-bold">
                                                    {article.title}
                                                </p>
                                                <p className="mt-0.5 break-words text-sm leading-6 text-ink-soft">
                                                    {article.excerpt}
                                                </p>
                                                <p className="mt-0.5 break-words text-sm text-ink-soft">
                                                    {[
                                                        categoryName(article.categoryId),
                                                        `${formatShortDate(article.publishedAt)} — ${formatMatchTime(article.publishedAt)}`,
                                                        links.length > 0
                                                            ? `مرتبط بـ: ${links.join("، ")}`
                                                            : null,
                                                        article.sourceName
                                                            ? `المصدر: ${article.sourceName}`
                                                            : null,
                                                    ]
                                                        .filter(Boolean)
                                                        .join(" — ")}
                                                </p>
                                            </div>
                                            <RowActions onEdit={() => setArticleForm(article)}>
                                                <DeleteAction
                                                    collection="news"
                                                    id={article.id}
                                                    label={article.title}
                                                    effect="الخبر هيتشال من قوائم الأخبار وصفحات البطولة/النادي/الفريق المرتبط بيها في العرض المحلي."
                                                />
                                            </RowActions>
                                        </li>
                                    );
                                })}
                            </ul>
                        </ListCard>
                        <Pagination
                            page={pageData.page}
                            pageCount={pageData.pageCount}
                            total={pageData.total}
                            onPage={setPage}
                        />
                    </>
                )}
            </section>

            {articleForm !== null ? (
                <ArticleForm
                    article={articleForm === "new" ? null : articleForm}
                    onClose={() => setArticleForm(null)}
                />
            ) : null}
            {categoryForm !== null ? (
                <CategoryForm
                    category={categoryForm === "new" ? null : categoryForm}
                    onClose={() => setCategoryForm(null)}
                />
            ) : null}
        </div>
    );
}

function FormActions({ submitLabel, onClose }: { submitLabel: string; onClose: () => void }) {
    return (
        <div className="flex flex-wrap gap-3 border-t border-white/10 pt-5">
            <Button type="submit">{submitLabel}</Button>
            <Button variant="secondary" onClick={onClose}>
                إلغاء
            </Button>
        </div>
    );
}

// ---------------------------------------------------------------------------
// Article form
// ---------------------------------------------------------------------------

type ArticleFormValues = {
    title: string;
    slug: string;
    excerpt: string;
    body: string;
    categoryId: string;
    competitionId: string | null;
    clubId: string | null;
    teamId: string | null;
    imageUrl: string;
    publishedAt: string;
    sourceName: string;
    sourceUrl: string;
};

function ArticleForm({ article, onClose }: { article: NewsArticle | null; onClose: () => void }) {
    const { dataset, mode, upsert, toast } = useAdmin();
    const slugTouched = useRef(Boolean(article));

    const form = useForm<ArticleFormValues>({
        resolver: zodResolver(newsFormSchema) as Resolver<ArticleFormValues>,
        defaultValues: {
            title: article?.title ?? "",
            slug: article?.slug ?? "",
            excerpt: article?.excerpt ?? "",
            body: article?.body ?? "",
            categoryId: article?.categoryId ?? "",
            competitionId: article?.competitionId ?? null,
            clubId: article?.clubId ?? null,
            teamId: article?.teamId ?? null,
            imageUrl: article?.imageUrl ?? "",
            publishedAt: article?.publishedAt ?? fromDateTimeLocal(nowDateTimeLocal()),
            sourceName: article?.sourceName ?? "",
            sourceUrl: article?.sourceUrl ?? "",
        },
    });
    const { control, handleSubmit, setValue, setError, clearErrors, formState } = form;
    const errors = formState.errors;
    // Typed-but-unpicked link names block the save (Phase 2).
    const [linkPending, setLinkPending] = useState({
        competitionId: false,
        clubId: false,
        teamId: false,
    });

    if (!dataset) return null;

    async function onSubmit(values: ArticleFormValues) {
        const pendingField = (
            [
                ["competitionId", "البطولة"],
                ["clubId", "النادي"],
                ["teamId", "الفريق"],
            ] as const
        ).find(([field]) => linkPending[field]);
        if (pendingField) {
            setError(pendingField[0], {
                message: pendingSelectionMessage(pendingField[1]),
            });
            return;
        }
        const entity: NewsArticle = {
            id: article?.id ?? newAdminId("news"),
            slug: values.slug.trim(),
            title: values.title.trim(),
            excerpt: values.excerpt.trim(),
            body: textOrNull(values.body),
            categoryId: values.categoryId,
            competitionId: values.competitionId,
            clubId: values.clubId,
            teamId: values.teamId,
            imageUrl: textOrNull(values.imageUrl),
            publishedAt: values.publishedAt,
            sourceName: textOrNull(values.sourceName),
            sourceUrl: textOrNull(values.sourceUrl),
        };
        if (
            !(await upsert("news", entity, entity.title, (info) => {
                    if (info.field === "slug")
                        setError("slug", { message: info.message });
                }))
        )
            return;
        toast(
            article
                ? `اتحفظ تعديل خبر «${entity.title}» ${savedWhere(mode)}.`
                : `اتضاف خبر «${entity.title}» ${savedWhere(mode)}.`,
        );
        onClose();
    }

    return (
        <Modal title={article ? "تعديل خبر" : "إضافة خبر"} onClose={onClose} wide>
            <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5" noValidate>
                <Controller
                    control={control}
                    name="title"
                    render={({ field }) => (
                        <Field label="عنوان الخبر" error={errors.title?.message}>
                            <input
                                type="text"
                                value={field.value}
                                onChange={(event) => {
                                    field.onChange(event.target.value);
                                    if (!slugTouched.current) {
                                        setValue("slug", slugify(event.target.value));
                                    }
                                }}
                                className={inputClasses}
                            />
                        </Field>
                    )}
                />
                <div className="grid gap-4 sm:grid-cols-2">
                    <Controller
                        control={control}
                        name="slug"
                        render={({ field }) => (
                            <Field
                                label="الرابط المختصر (slug)"
                                error={errors.slug?.message}
                                hint="حروف إنجليزية صغيرة وأرقام وشرطات فقط. لو العنوان عربي بس، اكتب الرابط هنا بالإنجليزية."
                            >
                                <input
                                    type="text"
                                    dir="ltr"
                                    value={field.value}
                                    onChange={(event) => {
                                        slugTouched.current = true;
                                        field.onChange(event.target.value);
                                    }}
                                    className={`${inputClasses} text-start`}
                                />
                            </Field>
                        )}
                    />
                    <Controller
                        control={control}
                        name="categoryId"
                        render={({ field }) => (
                            <SelectField
                                label="التصنيف"
                                value={field.value}
                                placeholder="اختر التصنيف"
                                error={errors.categoryId?.message}
                                options={dataset.newsCategories.map((category) => ({
                                    value: category.id,
                                    label: category.name,
                                }))}
                                onChange={field.onChange}
                            />
                        )}
                    />
                </div>
                <Controller
                    control={control}
                    name="excerpt"
                    render={({ field }) => (
                        <Field
                            label="ملخص الخبر (بيظهر في البطاقات)"
                            error={errors.excerpt?.message}
                        >
                            <textarea
                                rows={2}
                                value={field.value}
                                onChange={field.onChange}
                                className={inputClasses}
                            />
                        </Field>
                    )}
                />
                <Controller
                    control={control}
                    name="body"
                    render={({ field }) => (
                        <Field
                            label="تلخيص الخبر الكامل (يظهر في صفحة الخبر، والمصدر للنص الأصلي)"
                            error={errors.body?.message}
                        >
                            <textarea
                                rows={6}
                                value={field.value}
                                onChange={field.onChange}
                                className={inputClasses}
                            />
                        </Field>
                    )}
                />

                <fieldset className="rounded-card border border-white/10 bg-navy-900/50 p-4">
                    <legend className="px-2 font-bold">ربط الخبر (اختياري)</legend>
                    <div className="grid gap-4 sm:grid-cols-3">
                        <Controller
                            control={control}
                            name="competitionId"
                            render={({ field }) => (
                                <SearchableSelect
                                    label="بطولة"
                                    value={field.value ?? ""}
                                    emptyLabel="بدون بطولة"
                                    placeholder="ابحث عن بطولة..."
                                    error={errors.competitionId?.message}
                                    options={dataset.competitions.map((competition) => ({
                                        value: competition.id,
                                        label: competition.name,
                                    }))}
                                    onPendingChange={(pending) => {
                                        setLinkPending((current) => ({
                                            ...current,
                                            competitionId: pending,
                                        }));
                                        if (!pending) clearErrors("competitionId");
                                    }}
                                    onChange={(value) => field.onChange(value || null)}
                                />
                            )}
                        />
                        <Controller
                            control={control}
                            name="clubId"
                            render={({ field }) => (
                                <SearchableSelect
                                    label="نادٍ"
                                    value={field.value ?? ""}
                                    emptyLabel="بدون نادٍ"
                                    placeholder="ابحث عن نادٍ..."
                                    error={errors.clubId?.message}
                                    options={dataset.clubs.map((club) => ({
                                        value: club.id,
                                        label: club.name,
                                    }))}
                                    onPendingChange={(pending) => {
                                        setLinkPending((current) => ({
                                            ...current,
                                            clubId: pending,
                                        }));
                                        if (!pending) clearErrors("clubId");
                                    }}
                                    onChange={(value) => field.onChange(value || null)}
                                />
                            )}
                        />
                        <Controller
                            control={control}
                            name="teamId"
                            render={({ field }) => (
                                <SearchableSelect
                                    label="فريق"
                                    value={field.value ?? ""}
                                    emptyLabel="بدون فريق"
                                    placeholder="ابحث عن فريق..."
                                    error={errors.teamId?.message}
                                    options={dataset.teams.map((team) => ({
                                        value: team.id,
                                        label: team.name,
                                    }))}
                                    onPendingChange={(pending) => {
                                        setLinkPending((current) => ({
                                            ...current,
                                            teamId: pending,
                                        }));
                                        if (!pending) clearErrors("teamId");
                                    }}
                                    onChange={(value) => field.onChange(value || null)}
                                />
                            )}
                        />
                    </div>
                </fieldset>

                <div className="grid gap-4 sm:grid-cols-2">
                    <Controller
                        control={control}
                        name="publishedAt"
                        render={({ field }) => (
                            <Field
                                label="تاريخ ووقت النشر (بتوقيت القاهرة)"
                                error={errors.publishedAt?.message}
                            >
                                <input
                                    type="datetime-local"
                                    value={toDateTimeLocal(field.value)}
                                    onChange={(event) =>
                                        field.onChange(fromDateTimeLocal(event.target.value))
                                    }
                                    className={inputClasses}
                                />
                            </Field>
                        )}
                    />
                    <Controller
                        control={control}
                        name="imageUrl"
                        render={({ field }) => (
                            <ImageUploadField
                                label="صورة الخبر (اختياري)"
                                value={field.value}
                                onChange={field.onChange}
                                error={errors.imageUrl?.message}
                            />
                        )}
                    />
                    <Controller
                        control={control}
                        name="sourceName"
                        render={({ field }) => (
                            <Field
                                label="اسم المصدر (لو الخبر من موقع تاني)"
                                error={errors.sourceName?.message}
                            >
                                <input
                                    type="text"
                                    value={field.value}
                                    onChange={field.onChange}
                                    className={inputClasses}
                                />
                            </Field>
                        )}
                    />
                    <Controller
                        control={control}
                        name="sourceUrl"
                        render={({ field }) => (
                            <Field label="رابط المصدر (اختياري)" error={errors.sourceUrl?.message}>
                                <input
                                    type="url"
                                    dir="ltr"
                                    value={field.value}
                                    onChange={field.onChange}
                                    className={`${inputClasses} text-start`}
                                />
                            </Field>
                        )}
                    />
                </div>

                <FormActions
                    submitLabel={article ? "حفظ التعديل" : "إضافة الخبر"}
                    onClose={onClose}
                />
            </form>
        </Modal>
    );
}

// ---------------------------------------------------------------------------
// Category form
// ---------------------------------------------------------------------------

type CategoryFormValues = { name: string; slug: string };

function CategoryForm({
    category,
    onClose,
}: {
    category: NewsCategory | null;
    onClose: () => void;
}) {
    const { mode, upsert, toast } = useAdmin();
    const slugTouched = useRef(Boolean(category));

    const form = useForm<CategoryFormValues>({
        resolver: zodResolver(newsCategoryFormSchema) as Resolver<CategoryFormValues>,
        defaultValues: {
            name: category?.name ?? "",
            slug: category?.slug ?? "",
        },
    });
    const { control, handleSubmit, setValue, setError, formState } = form;
    const errors = formState.errors;

    async function onSubmit(values: CategoryFormValues) {
        const entity: NewsCategory = {
            id: category?.id ?? newAdminId("news-category"),
            slug: values.slug.trim(),
            name: values.name.trim(),
        };
        if (
            !(await upsert("newsCategories", entity, entity.name, (info) => {
                    if (info.field === "slug")
                        setError("slug", { message: info.message });
                }))
        )
            return;
        toast(
            category
                ? `اتحفظ تعديل تصنيف «${entity.name}» ${savedWhere(mode)}.`
                : `اتضاف تصنيف «${entity.name}» ${savedWhere(mode)}.`,
        );
        onClose();
    }

    return (
        <Modal title={category ? "تعديل تصنيف" : "إضافة تصنيف"} onClose={onClose}>
            <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5" noValidate>
                <Controller
                    control={control}
                    name="name"
                    render={({ field }) => (
                        <Field label="اسم التصنيف" error={errors.name?.message}>
                            <input
                                type="text"
                                value={field.value}
                                onChange={(event) => {
                                    field.onChange(event.target.value);
                                    if (!slugTouched.current) {
                                        setValue("slug", slugify(event.target.value));
                                    }
                                }}
                                className={inputClasses}
                            />
                        </Field>
                    )}
                />
                <Controller
                    control={control}
                    name="slug"
                    render={({ field }) => (
                        <Field
                            label="الرابط المختصر (slug)"
                            error={errors.slug?.message}
                            hint="حروف إنجليزية صغيرة وأرقام وشرطات فقط. لو الاسم عربي بس، اكتب الرابط هنا بالإنجليزية."
                        >
                            <input
                                type="text"
                                dir="ltr"
                                value={field.value}
                                onChange={(event) => {
                                    slugTouched.current = true;
                                    field.onChange(event.target.value);
                                }}
                                className={`${inputClasses} text-start`}
                            />
                        </Field>
                    )}
                />
                <FormActions
                    submitLabel={category ? "حفظ التعديل" : "إضافة التصنيف"}
                    onClose={onClose}
                />
            </form>
        </Modal>
    );
}

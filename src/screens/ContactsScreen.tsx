import { useState, type FormEvent } from "react";
import {
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  Star,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { useLanguage } from "../i18n";
import type { EmergencyContact } from "../types/suraksh";

interface ContactsScreenProps {
  contacts: EmergencyContact[];
  onAddOrUpdateContact: (
    existingId: string | null,
    name: string,
    relation: string,
    phone: string,
    isPrimary: boolean
  ) => void;
  onRemoveContact: (contactId: string) => void;
  onToggleAutoShare: (contactId: string) => void;
  onSetPrimary: (contactId: string) => void;
  onCallContact: (contact: EmergencyContact) => void;
  onSendCheckIn: (contact: EmergencyContact) => void;
}

export function ContactsScreen({
  contacts,
  onAddOrUpdateContact,
  onRemoveContact,
  onToggleAutoShare,
  onSetPrimary,
  onCallContact,
  onSendCheckIn,
}: ContactsScreenProps) {
  const { t } = useLanguage();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<EmergencyContact | null>(
    null
  );

  const [name, setName] = useState("");
  const [relation, setRelation] = useState("");
  const [phone, setPhone] = useState("+91 ");
  const [isPrimary, setIsPrimary] = useState(false);

  const autoShareCount = contacts.filter((c) => c.autoShareLocation).length;

  const openAddModal = () => {
    setEditingContact(null);
    setName("");
    setRelation("");
    setPhone("+91 ");
    setIsPrimary(contacts.length === 0);
    setModalOpen(true);
  };

  const openEditModal = (contact: EmergencyContact) => {
    setEditingContact(contact);
    setName(contact.name);
    setRelation(contact.relation);
    setPhone(contact.phone);
    setIsPrimary(contact.isPrimary);
    setModalOpen(true);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const digitsCount = phone.replace(/\D/g, "").length;
    if (!name.trim() || digitsCount < 7) return;
    onAddOrUpdateContact(
      editingContact?.id ?? null,
      name,
      relation,
      phone,
      isPrimary
    );
    setModalOpen(false);
  };

  const isFormValid =
    name.trim().length > 0 && phone.replace(/\D/g, "").length >= 7;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#21121B] dark:text-[#FAF3EB]">
            {t.contacts.title}
          </h1>
          <p className="mt-1 text-sm text-[#6B5663] dark:text-[#CDB9C4]">
            {contacts.length === 0
              ? t.contacts.emptySubtitle
              : t.contacts.summaryCount(contacts.length, autoShareCount)}
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-[#3A112F] dark:bg-[#E8C68E] px-5 py-2.5 text-sm font-semibold text-white dark:text-[#280A20] hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
          {t.contacts.addContact}
        </button>
      </div>

      {contacts.length === 0 ? (
        <div className="rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-10 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F4EDE2] dark:bg-[#2E1426] text-[#3A112F] dark:text-[#E8C68E]">
            <UserPlus className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-lg font-semibold text-[#21121B] dark:text-[#FAF3EB]">
            {t.contacts.noContactsTitle}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-[#6B5663] dark:text-[#CDB9C4]">
            {t.contacts.noContactsDesc}
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#3A112F] dark:bg-[#E8C68E] px-5 py-2.5 text-sm font-semibold text-white dark:text-[#280A20]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t.contacts.addFirstContact}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {contacts.map((contact) => (
            <article
              key={contact.id}
              className={`flex flex-col justify-between rounded-3xl border p-5 sm:p-6 transition-colors ${
                contact.isPrimary
                  ? "border-[#B38034] bg-[#FFFFFF] dark:bg-[#220E1C]"
                  : "border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C]"
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate font-display text-lg font-bold text-[#21121B] dark:text-[#FAF3EB]">
                        {contact.name}
                      </h2>
                      {contact.isPrimary && (
                        <span className="text-xs font-semibold text-[#B38034] dark:text-[#E8C68E]">
                          · {t.contacts.primaryBadge}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#6B5663] dark:text-[#CDB9C4]">
                      {contact.relation} ·{" "}
                      <span className="font-mono-tabular font-medium text-[#21121B] dark:text-[#FAF3EB]">
                        {contact.phone}
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSetPrimary(contact.id)}
                      aria-label={t.contacts.setAsPrimary}
                      title={t.contacts.setAsPrimary}
                      className="flex h-10 w-10 items-center justify-center rounded-xl text-[#B38034] dark:text-[#E8C68E] hover:bg-[#F4EDE2] dark:hover:bg-[#2E1426] transition-colors"
                    >
                      <Star
                        className="h-4 w-4"
                        fill={contact.isPrimary ? "currentColor" : "none"}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(contact)}
                      aria-label={t.contacts.editModalTitle}
                      className="flex h-10 w-10 items-center justify-center rounded-xl text-[#6B5663] dark:text-[#CDB9C4] hover:bg-[#F4EDE2] dark:hover:bg-[#2E1426] transition-colors"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveContact(contact.id)}
                      aria-label={contact.name}
                      className="flex h-10 w-10 items-center justify-center rounded-xl text-[#991B1B] dark:text-[#FCA5A5] hover:bg-[#FDE8E8] dark:hover:bg-[#3A1015] transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Auto-share toggle row */}
                <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-[#F4EDE2] dark:bg-[#2E1426] px-4 py-2.5">
                  <span className="text-xs font-medium text-[#21121B] dark:text-[#FAF3EB]">
                    {t.contacts.includeInSos}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={contact.autoShareLocation}
                    aria-label={`${contact.name} — ${t.contacts.includeInSos}`}
                    onClick={() => onToggleAutoShare(contact.id)}
                    className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors ${
                      contact.autoShareLocation
                        ? "bg-[#3A112F] dark:bg-[#E8C68E]"
                        : "bg-[#E3D6C5] dark:bg-[#5B3650]"
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white dark:bg-[#160812] shadow transition-transform ${
                        contact.autoShareLocation
                          ? "translate-x-5"
                          : "translate-x-0.5"
                      }`}
                    />
                  </button>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => onCallContact(contact)}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#E3D6C5] dark:border-[#5B3650] bg-transparent px-4 py-2 text-sm font-semibold text-[#21121B] dark:text-[#FAF3EB] hover:bg-[#F4EDE2] dark:hover:bg-[#2E1426] transition-colors whitespace-nowrap"
                >
                  <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {t.contacts.callBtn}
                </button>
                <button
                  type="button"
                  onClick={() => onSendCheckIn(contact)}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#3A112F] dark:bg-[#E8C68E] px-4 py-2 text-sm font-semibold text-white dark:text-[#280A20] hover:opacity-95 transition-opacity whitespace-nowrap"
                >
                  <MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {t.contacts.checkInBtn}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Add / Edit Contact Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="contact-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-6 shadow-xl">
            <div className="flex items-center justify-between gap-4">
              <h2
                id="contact-modal-title"
                className="font-display text-xl font-bold text-[#21121B] dark:text-[#FAF3EB]"
              >
                {editingContact
                  ? t.contacts.editModalTitle
                  : t.contacts.addModalTitle}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label={t.common.close}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#6B5663] dark:text-[#CDB9C4] hover:bg-[#F4EDE2] dark:hover:bg-[#2E1426]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="contact-name"
                  className="block text-xs font-semibold text-[#6B5663] dark:text-[#CDB9C4]"
                >
                  {t.contacts.fullName}
                </label>
                <input
                  id="contact-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t.contacts.fullNamePlaceholder}
                  className="mt-1.5 w-full rounded-xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FAF6F0] dark:bg-[#160812] px-3.5 py-2.5 text-sm text-[#21121B] dark:text-[#FAF3EB] focus:border-[#3A112F] dark:focus:border-[#E8C68E] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="contact-relation"
                  className="block text-xs font-semibold text-[#6B5663] dark:text-[#CDB9C4]"
                >
                  {t.contacts.relationship}
                </label>
                <input
                  id="contact-relation"
                  type="text"
                  value={relation}
                  onChange={(e) => setRelation(e.target.value)}
                  placeholder={t.contacts.relationshipPlaceholder}
                  className="mt-1.5 w-full rounded-xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FAF6F0] dark:bg-[#160812] px-3.5 py-2.5 text-sm text-[#21121B] dark:text-[#FAF3EB] focus:border-[#3A112F] dark:focus:border-[#E8C68E] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="contact-phone"
                  className="block text-xs font-semibold text-[#6B5663] dark:text-[#CDB9C4]"
                >
                  {t.contacts.mobileNumber}
                </label>
                <input
                  id="contact-phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 XXXXX XXXXX"
                  className="mt-1.5 w-full rounded-xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FAF6F0] dark:bg-[#160812] px-3.5 py-2.5 text-sm font-mono-tabular text-[#21121B] dark:text-[#FAF3EB] focus:border-[#3A112F] dark:focus:border-[#E8C68E] focus:outline-none"
                />
              </div>

              <label className="flex min-h-[44px] cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  checked={isPrimary}
                  onChange={(e) => setIsPrimary(e.target.checked)}
                  className="h-4 w-4 accent-[#3A112F] dark:accent-[#E8C68E]"
                />
                <span className="text-sm text-[#21121B] dark:text-[#FAF3EB]">
                  {t.contacts.setAsPrimary}
                </span>
              </label>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-semibold text-[#6B5663] dark:text-[#CDB9C4] hover:bg-[#F4EDE2] dark:hover:bg-[#2E1426]"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={!isFormValid}
                  className="min-h-[44px] rounded-xl bg-[#3A112F] dark:bg-[#E8C68E] px-5 py-2 text-sm font-semibold text-white dark:text-[#280A20] disabled:opacity-45"
                >
                  {t.contacts.saveContact}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

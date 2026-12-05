import React from "react";
import { UploadIcon } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { createGroup, listGroups } from "../../Redux/groupRedux/groupThunk";
import {
  selectCreateGroupStatus,
  selectGroupError,
} from "../../Redux/groupRedux/groupSelector";
import { createGroupChat, listChats } from "../../Redux/chatRedux/chatThunk";
import { setCurrentChat } from "../../Redux/chatRedux/chatSlice";
import AppModal from "../AppModal";

const NewGroupForm = ({ onClose }) => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const createStatus = useSelector(selectCreateGroupStatus);
  const groupError = useSelector(selectGroupError);
  const [formValues, setFormValues] = React.useState({
    name: "",
    userName: "",
    description: "",
  });
  const [formError, setFormError] = React.useState("");
  const [fileName, setFileName] = React.useState("No cover selected");
  const [mediaFile, setMediaFile] = React.useState(null);

  const closeForm = () => {
    if (onClose) onClose();
    else navigate("/home");
  };

  const handleFileChange = (event) => {
    const file = event.target.files?.[0];
    setFileName(file ? file.name : "No cover selected");
    setMediaFile(file || null);
  };

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormValues((previous) => ({ ...previous, [name]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError("");
    if (!formValues.name.trim()) return setFormError("Group name is required");
    if (!formValues.userName.trim())
      return setFormError("Username is required");

    const formData = new FormData();
    formData.append("name", formValues.name.trim());
    formData.append("userName", formValues.userName.trim());
    formData.append("description", formValues.description.trim());
    if (mediaFile) formData.append("media", mediaFile);

    const groupResult = await dispatch(createGroup(formData));
    if (!createGroup.fulfilled.match(groupResult)) {
      setFormError(
        groupResult.payload?.err ||
          groupResult.payload?.message ||
          "Failed to create group",
      );
      return;
    }

    const groupId = groupResult.payload?.groupId;
    if (!groupId) {
      await dispatch(listGroups({ limit: 20, force: true }));
      closeForm();
      return;
    }

    const chatResult = await dispatch(createGroupChat({ groupId, payload: {} }));
    if (createGroupChat.fulfilled.match(chatResult)) {
      const listResult = await dispatch(listChats({ limit: 50, force: true }));
      if (listChats.fulfilled.match(listResult)) {
        const matched = (listResult.payload?.items || []).find(
          (chat) =>
            String(chat?.groupId?._id || chat?.groupId || "") ===
            String(groupId),
        );
        if (matched) dispatch(setCurrentChat(matched));
      }
    }
    await dispatch(listGroups({ limit: 20, force: true }));
    closeForm();
  };

  const isLoading = createStatus === "loading";

  return (
    <AppModal
      title="Create a group"
      description="Set up a group and start a conversation."
      onClose={closeForm}
    >
      <form className="grid gap-4" onSubmit={handleSubmit}>
        <label htmlFor="group-cover-input" className="group flex cursor-pointer items-center gap-3 rounded-2xl border border-dashed border-[#4a7f4a]/40 bg-white/80 p-3 transition hover:bg-[#eef7e6]">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[#eaf4e2] text-[#4a7f4a]">
            <UploadIcon size={19} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold uppercase tracking-wide text-[#4a7f4a]">
              Group cover
            </span>
            <span className="mt-1 block truncate text-sm text-[var(--text-muted)]">
              {fileName}
            </span>
          </span>
          <span className="rounded-lg border border-[#6fa63a]/35 bg-white px-3 py-1.5 text-xs font-semibold text-[#2f5b2f]">
            Choose
          </span>
        </label>
        <input
          id="group-cover-input"
          type="file"
          name="media"
          accept="image/*"
          aria-label="Choose group cover image"
          className="sr-only"
          onChange={handleFileChange}
        />

        <label className="grid gap-1.5 text-sm font-medium text-[#355f35]">
          Group name
          <input
            type="text"
            name="name"
            value={formValues.name}
            onChange={handleChange}
            placeholder="e.g. Weekend hikers"
            autoComplete="organization"
            required
            className="rounded-xl border border-[#6fa63a]/30 bg-white px-3 py-2.5 text-sm text-[rgba(23,3,3,0.87)] outline-none transition focus:border-[#4a7f4a] focus:ring-0 focus-visible:outline-none"
          />
        </label>

        <label className="grid gap-1.5 text-sm font-medium text-[#355f35]">
          Group username
          <input
            type="text"
            name="userName"
            value={formValues.userName}
            onChange={handleChange}
            placeholder="Choose a unique username"
            autoComplete="username"
            required
            className="rounded-xl border border-[#6fa63a]/30 bg-white px-3 py-2.5 text-sm text-[rgba(23,3,3,0.87)] outline-none transition focus:border-[#4a7f4a] focus:ring-0 focus-visible:outline-none"
          />
        </label>

        <label className="grid gap-1.5 text-sm font-medium text-[#355f35]">
          Description <span className="font-normal text-[var(--text-muted)]">(optional)</span>
          <textarea
            name="description"
            value={formValues.description}
            onChange={handleChange}
            rows={3}
            placeholder="What is this group about?"
            className="resize-y rounded-xl border border-[#6fa63a]/30 bg-white px-3 py-2.5 text-sm text-[rgba(23,3,3,0.87)] outline-none transition focus:border-[#4a7f4a] focus:ring-0 focus-visible:outline-none"
          />
        </label>

        {(formError || groupError) && (
          <p className="text-sm text-red-600" role="alert">
            {formError || groupError}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={closeForm}
            className="rounded-xl border border-[#6fa63a]/30 bg-white px-4 py-2.5 text-sm font-semibold text-[#355f35] hover:bg-[#f3f9ee]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isLoading}
            className="rounded-xl bg-[#4a7f4a] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#3f6e3f] disabled:opacity-60"
          >
            {isLoading ? "Creating group..." : "Create group"}
          </button>
        </div>
      </form>
    </AppModal>
  );
};

export default NewGroupForm;

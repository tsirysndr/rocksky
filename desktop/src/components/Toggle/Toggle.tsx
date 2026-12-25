import styled from "@emotion/styled";

const Toggle = styled.button<{ on: boolean }>`
  display: inline-flex;
  align-items: center;
  width: 36px;
  height: 20px;
  border-radius: 10px;
  background: ${({ on }) =>
    on ? "var(--color-primary)" : "var(--color-border)"};
  border: none;
  position: relative;
  cursor: pointer;
  flex-shrink: 0;
  transition: background 0.2s;
  &::after {
    content: "";
    position: absolute;
    top: 2px;
    left: ${({ on }) => (on ? "18px" : "2px")};
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--color-on-primary);
    transition: left 0.2s;
  }
`;

export default Toggle;

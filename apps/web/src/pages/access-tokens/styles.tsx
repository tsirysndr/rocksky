import styled from "@emotion/styled";

export const Header = styled.div`
  display: flex;
  flex-direction: row;
  justify-content: space-between;
  margin-bottom: 30px;
`;

export const Code = styled.div`
  background-color: var(--color-text);
  color: var(--color-background);
  padding: 5px;
  display: inline-block;
  border-radius: 5px;
  font-family: monospace;
  word-break: break-all;
`;
